import os, json, stripe, time
from datetime import datetime, date
from django.http import JsonResponse, StreamingHttpResponse, HttpResponse
from django.contrib import auth
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.db import transaction, IntegrityError
from django.core.exceptions import ValidationError, ObjectDoesNotExist
from django.core.validators import validate_email
from django.views.decorators.csrf import ensure_csrf_cookie, csrf_exempt
from django.views.decorators.http import require_POST
from django.utils import timezone
from django import forms
from domain.rules import slots, overlaps, MADRID
from .models import Player, Court, Field, Booking, Match, Tournament, Review
from .services import reserve, checkout, reconcile, recalculate, open_game, join_game


def game_info(b, user_id, rating):
    from domain.rules import entry_problem

    guests = list(b.guests.all())
    members = [b.owner_id] + [p.user_id for p in guests]
    return dict(
        id=b.pk,
        host=b.owner.first_name or "Jugador",
        count=len(members),
        minimum=b.minimum,
        maximum=b.maximum,
        problem=entry_problem(
            len(members), user_id in members, rating, b.minimum, b.maximum
        ),
    )


def board(day, user_id=None):
    rating = (
        Player.objects.filter(user_id=user_id).values_list("rating", flat=True).first()
    )
    now = timezone.now()
    rows = []
    for court in Court.objects.filter(enabled=True).order_by("pk"):
        busy = list(
            court.booking_set.filter(
                start__date=day, state__in=["confirmed", "pending"]
            )
            .select_related("owner", "match")
            .prefetch_related("guests")
        )
        rows.append(
            dict(
                name=court.name,
                id=court.pk,
                cents=court.cents,
                games={
                    b.start.astimezone(MADRID).isoformat(): game_info(
                        b, user_id, rating
                    )
                    for b in busy
                    if b.start > now
                    and b.state == "confirmed"
                    and b.open_game
                    and not hasattr(b, "match")
                },
                times={
                    s.isoformat(): s > now
                    and not any(overlaps(s, b.start) for b in busy)
                    for s in slots(day, court.opens, court.closes)
                },
            )
        )
    return rows


def events(day, user_id):
    last = None
    for _ in range(20):
        data = json.dumps(board(day, user_id))
        yield ("data: " + data + "\n\n") if data != last else ": ping\n\n"
        last = data
        time.sleep(2)


class ProfileForm(forms.ModelForm):
    class Meta:
        model = Player
        fields = ["phone", "gender", "side", "photo"]


@transaction.atomic
def profile(r, create):
    d = r.POST
    email = d["email"].strip().lower()
    validate_email(email)
    if len(email) > 150 or not d["first"].strip() or not d["last"].strip():
        raise ValueError("Revisa tus datos")
    user = User() if create else r.user
    user.email = user.username = email
    user.first_name = d["first"].strip()
    user.last_name = d["last"].strip()
    if create:
        validate_password(d["password"], user)
        user.set_password(d["password"])
    user.full_clean()
    user.save()
    p = Player(user=user, initial=float(d["level"])) if create else user.player
    if create:
        p.rating = p.initial
    form = ProfileForm(d, r.FILES, instance=p)
    if not form.is_valid():
        raise ValidationError(form.errors.as_data())
    if r.FILES and (
        p.photo.size > 3000000
        or r.FILES["photo"].content_type
        not in ["image/jpeg", "image/png", "image/webp"]
    ):
        raise ValueError("Foto JPG, PNG o WebP de hasta 3 MB")
    if r.FILES:
        from uuid import uuid4

        p.photo.name = uuid4().hex + "." + r.FILES["photo"].content_type.split("/")[1]
    for f in Field.objects.all():
        v = d.get("extra" + str(f.pk), "").strip()
        if f.required and not v:
            raise ValueError("Falta " + f.label)
        p.extras[str(f.pk)] = v[:500]
    p.full_clean()
    p.save()
    if create:
        auth.login(r, user)


def public(p):
    return dict(
        id=p.pk,
        name=p.user.get_full_name(),
        side=p.side,
        rating=p.rating,
        photo=f"/api/photo/{p.pk}" if p.photo else "",
    )


def photo(r, pk):
    from django.http import FileResponse, Http404

    if not r.user.is_authenticated:
        raise Http404
    p = Player.objects.filter(pk=pk).first()
    if not p or not p.photo:
        raise Http404
    return FileResponse(
        p.photo.open(),
        content_type=(
            "image/" + p.photo.name.split(".")[-1]
            if p.photo.name.endswith((".jpeg", ".png", ".webp"))
            else "application/octet-stream"
        ),
    )


@ensure_csrf_cookie
def api(r, action):
    u = r.user
    d = r.POST
    try:
        if action == "session":
            fields = list(Field.objects.values())
            if not u.is_authenticated:
                return JsonResponse(dict(fields=fields))
            p = Player.objects.filter(user=u).first()
            return JsonResponse(
                dict(
                    fields=fields,
                    first=u.first_name or u.username,
                    last=u.last_name,
                    email=u.email,
                    admin=u.is_staff,
                    teacher=u.groups.filter(name="Profesor").exists(),
                    profile=(
                        {
                            **public(p),
                            "gender": p.gender,
                            "phone": p.phone,
                            "extras": p.extras,
                        }
                        if p
                        else None
                    ),
                )
            )
        if r.method == "POST":
            if action == "signup" and not u.is_authenticated:
                profile(r, True)
            elif action == "login":
                user = auth.authenticate(
                    r, username=d["email"].strip().lower(), password=d["password"]
                )
                if not user:
                    raise ValueError("Credenciales incorrectas")
                auth.login(r, user)
            elif not u.is_authenticated:
                return JsonResponse({"error": "Acceso requerido"}, status=403)
            elif action == "logout":
                auth.logout(r)
            elif action == "profile":
                profile(r, False)
            elif action == "join-game":
                join_game(u, int(d["booking"]))
            elif action == "open-game":
                open_game(
                    u, int(d["booking"]), float(d["minimum"]), float(d["maximum"])
                )
            elif action == "book":
                limits = (
                    (float(d["minimum"]), float(d["maximum"]))
                    if d.get("open") == "yes"
                    else None
                )
                b = reserve(
                    u, int(d["court"]), datetime.fromisoformat(d["start"]), limits
                )
                if b.cents:
                    try:
                        s = checkout(b)
                        Booking.objects.filter(pk=b.pk).update(checkout=s.id)
                        return JsonResponse({"url": s.url})
                    except (stripe.StripeError, KeyError):
                        raise ValueError(
                            "Pago pendiente de comprobación. Consulta tus reservas."
                        )
            elif action == "join":
                Tournament.objects.get(
                    pk=int(d["id"]), date__gte=timezone.localdate()
                ).players.add(u.player)
            elif action == "review":
                with transaction.atomic():
                    m = (
                        Match.objects.select_for_update()
                        .exclude(winner="")
                        .get(pk=int(d["match"]))
                    )
                    ids = m.ids()
                    target = int(d["target"])
                    if ids.index(target) // 2 == ids.index(u.player.pk) // 2:
                        raise ValueError("Solo rivales")
                    review = Review(
                        match=m,
                        author=u.player,
                        target_id=target,
                        value=int(d["value"]),
                    )
                    review.full_clean()
                    review.save()
                    recalculate()
            else:
                raise ValueError("Operación incorrecta")
            return JsonResponse({"ok": True})
        if not u.is_authenticated:
            return JsonResponse({"error": "Acceso requerido"}, status=403)
        if action == "live":
            return StreamingHttpResponse(
                events(date.fromisoformat(r.GET["date"]), u.pk),
                content_type="text/event-stream",
                headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
            )
        if action == "data":
            from django.db.models import Q

            bookings = Booking.objects.filter(Q(owner=u) | Q(guests__user=u)).distinct()
            if u.groups.filter(name="Profesor").exists() or u.is_superuser:
                bookings = Booking.objects.all()
            return JsonResponse(
                dict(
                    players=[
                        public(p)
                        for p in Player.objects.select_related("user").filter(
                            user__is_active=True
                        )
                    ],
                    matches=[
                        dict(
                            id=m.pk,
                            ids=m.ids(),
                            date=m.booking.start,
                            score=m.score,
                            winner=m.winner,
                            event=m.tournament_id,
                        )
                        for m in Match.objects.select_related("booking").order_by(
                            "-booking__start"
                        )
                    ],
                    tournaments=[
                        dict(
                            id=t.pk,
                            title=t.title,
                            date=t.date,
                            details=t.details,
                            joined=t.players.filter(user=u).exists(),
                        )
                        for t in Tournament.objects.order_by("date")
                    ],
                    bookings=[
                        dict(
                            court=b.court.name,
                            start=b.start,
                            cents=b.cents,
                            state=b.state,
                            own=b.owner_id == u.id,
                            id=b.pk,
                            canOpen=(
                                b.owner_id == u.id
                                and not b.open_game
                                and b.state == "confirmed"
                                and b.start > timezone.now()
                                and b.court.enabled
                                and not hasattr(b, "match")
                            ),
                            game=(
                                game_info(b, u.pk, None)
                                if b.open_game and b.state == "confirmed"
                                else None
                            ),
                            joined=any(g.user_id == u.id for g in b.guests.all()),
                            roster=(
                                [g.user.first_name for g in b.guests.all()]
                                if b.owner_id == u.id
                                else []
                            ),
                        )
                        for b in bookings.select_related("court", "owner", "match")
                        .prefetch_related("guests__user")
                        .order_by("-start")
                    ],
                )
            )
        raise ValueError("Ruta incorrecta")
    except IntegrityError:
        return JsonResponse({"error": "Plaza ocupada o registro duplicado"}, status=409)
    except ValidationError as e:
        return JsonResponse({"error": " ".join(e.messages)}, status=400)
    except (ValueError, KeyError, ObjectDoesNotExist, OverflowError) as e:
        return JsonResponse(
            {"error": str(e) if isinstance(e, ValueError) else "Revisa los datos"},
            status=400,
        )


@csrf_exempt
@require_POST
def webhook(r):
    try:
        event = stripe.Webhook.construct_event(
            r.body, r.headers["Stripe-Signature"], os.environ["STRIPE_WEBHOOK"]
        )
        if event.type in ("checkout.session.completed", "checkout.session.expired"):
            reconcile(event.data.object)
    except (KeyError, ValueError, stripe.SignatureVerificationError):
        return HttpResponse(status=400)
    return HttpResponse(status=200)
