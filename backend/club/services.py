import os, stripe
from django.db import transaction
from django.utils import timezone
from domain.rules import slots, STEP, MADRID, level
from .models import Booking, Court, Occupancy, Player, Match
from django.db.models import Avg

stripe.api_key = os.getenv("STRIPE_SECRET")


@transaction.atomic
def reserve(user, court_id, start, limits=None):
    court = Court.objects.select_for_update().get(pk=court_id, enabled=True)
    if (
        start.tzinfo is None
        or start <= timezone.now()
        or start
        not in slots(start.astimezone(MADRID).date(), court.opens, court.closes)
    ):
        raise ValueError("Horario incorrecto o pasado")
    if court.cents and not (
        stripe.api_key and os.getenv("STRIPE_WEBHOOK") and os.getenv("ORIGIN")
    ):
        raise ValueError("Cobro pendiente de configurar")
    from domain.rules import DURATION

    player = Player.objects.select_for_update().filter(user=user).first()
    if (
        player
        and player.joined_games.filter(
            state="confirmed", start__gt=start - DURATION, start__lt=start + DURATION
        ).exists()
    ):
        raise ValueError("Ya te has unido a otra partida a esa hora.")
    b = Booking(
        owner=user,
        court=court,
        start=start,
        cents=court.cents,
        state="pending" if court.cents else "confirmed",
    )
    if limits is not None:
        set_range(b, *limits)
    b.save()
    Occupancy.objects.bulk_create(
        [Occupancy(court=court, start=start + i * STEP, booking=b) for i in range(3)]
    )
    return b


def checkout(b):
    base = os.environ["ORIGIN"]
    return stripe.checkout.Session.create(
        mode="payment",
        payment_method_types=["card"],
        client_reference_id=str(b.pk),
        line_items=[
            {
                "price_data": {
                    "currency": "eur",
                    "unit_amount": b.cents,
                    "product_data": {"name": str(b.court)},
                },
                "quantity": 1,
            }
        ],
        success_url=base + "/",
        cancel_url=base + "/",
        expires_at=int(b.created.timestamp()) + 2100,
        idempotency_key=f"booking-{b.pk}",
    )


@transaction.atomic
def reconcile(session):
    b = Booking.objects.select_for_update().get(pk=int(session.client_reference_id))
    if b.state != "pending":
        return
    if (
        b.checkout not in (None, session.id)
        or session.amount_total != b.cents
        or session.currency != "eur"
    ):
        raise ValueError("Importe o sesión incorrectos")
    b.checkout = session.id
    if session.payment_status == "paid":
        b.state = "confirmed"
    elif session.status == "expired":
        b.state = "expired"
        b.occupancy_set.all().delete()
    b.save()


@transaction.atomic
def recalculate():
    players = {p.id: p for p in Player.objects.select_for_update().order_by("id")}
    for p in players.values():
        p.rating = p.initial
    for m in Match.objects.exclude(winner="").order_by("booking__start", "pk"):
        ids = m.ids()
        scores = [players[i].rating for i in ids]
        for j, i in enumerate(ids):
            r = (
                m.review_set.filter(target_id=i).aggregate(Avg("value"))["value__avg"]
                or 3
            )
            players[i].rating = level(
                [scores[j], scores[j ^ 1]],
                scores[2:] if j < 2 else scores[:2],
                m.winner == ("AB" if j < 2 else "CD"),
                r,
            )
    Player.objects.bulk_update(players.values(), ["rating"])


def set_range(booking, low, high):
    if not 0 <= low <= high <= 7:
        raise ValueError("Elige un intervalo de nivel válido entre 0 y 7.")
    booking.minimum, booking.maximum = low, high
    booking.open_game = True


@transaction.atomic
def open_game(user, pk, low, high):
    booking = Booking.objects.select_for_update().get(pk=pk, owner=user)
    if (
        booking.open_game
        or booking.state != "confirmed"
        or booking.start <= timezone.now()
        or not booking.court.enabled
        or hasattr(booking, "match")
    ):
        raise ValueError("Esta reserva no se puede abrir.")
    set_range(booking, low, high)
    booking.save(update_fields=["minimum", "maximum", "open_game"])


@transaction.atomic
def join_game(user, pk):
    from domain.rules import entry_problem, DURATION
    from django.db.models import Q

    booking = Booking.objects.select_for_update().get(pk=pk)
    if (
        not booking.open_game
        or booking.state != "confirmed"
        or booking.start <= timezone.now()
        or not booking.court.enabled
        or hasattr(booking, "match")
    ):
        raise ValueError("La partida ya no está disponible.")
    player = Player.objects.select_for_update().get(user=user)
    error = entry_problem(
        1 + booking.guests.count(),
        booking.owner_id == user.pk or booking.guests.filter(pk=player.pk).exists(),
        player.rating,
        booking.minimum,
        booking.maximum,
    )
    if error:
        raise ValueError(error)
    if Booking.objects.filter(
        Q(owner=user) | Q(guests=player),
        state__in=["confirmed", "pending"],
        start__gt=booking.start - DURATION,
        start__lt=booking.start + DURATION,
    ).exists():
        raise ValueError("Ya tienes otra partida a esa hora.")
    booking.guests.add(player)
