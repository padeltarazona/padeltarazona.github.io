from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from datetime import timedelta, time
from types import SimpleNamespace
from django.test import TransactionTestCase, SimpleTestCase
from django.db import IntegrityError, connections
from django.contrib.auth.models import User
from django.utils import timezone
from domain.rules import slots, overlaps, level
from .models import Court, Booking, Occupancy, Player, Match
from .services import reserve, reconcile


class Rules(SimpleTestCase):
    def test_levels(self):
        self.assertGreater(level([3, 3], [5, 5], True), level([3, 3], [2, 2], True))
        self.assertLess(level([3, 3], [3, 3], False), 3)
        self.assertEqual(level([7, 7], [7, 7], True), 7)
        self.assertEqual(level([0, 0], [0, 0], False), 0)
        self.assertGreater(
            level([3, 3], [3, 3], True, 5), level([3, 3], [3, 3], True, 1)
        )

    def test_grid(self):
        t = list(slots(timezone.localdate(), time(8), time(22)))
        self.assertEqual(len(t), 26)
        self.assertEqual(t[-1].time(), time(20, 30))
        self.assertTrue(overlaps(t[0], t[2]))
        self.assertFalse(overlaps(t[0], t[3]))


class Club(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="a")
        self.c = Court.objects.create(name="Test", cents=0)
        self.t = next(
            slots(timezone.localdate() + timedelta(days=1), time(8), time(22))
        )

    def test_race(self):
        barrier = Barrier(2)

        def run(i):
            try:
                barrier.wait()
                reserve(self.user, self.c.id, self.t + timedelta(minutes=i))
                return True
            except IntegrityError:
                return False
            finally:
                connections.close_all()

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(run, [0, 30])), 1)
        self.assertEqual(Occupancy.objects.count(), 3)
        self.assertEqual(Booking.objects.count(), 1)

    def test_time(self):
        with self.assertRaises(ValueError):
            reserve(self.user, self.c.id, self.t + timedelta(minutes=1))
        reserve(self.user, self.c.id, self.t)
        reserve(self.user, self.c.id, self.t + timedelta(minutes=90))

    def test_payment(self):
        b = reserve(self.user, self.c.id, self.t)
        b.state = "pending"
        b.save()
        s = SimpleNamespace(
            client_reference_id=b.pk,
            id="test",
            amount_total=0,
            currency="eur",
            payment_status="paid",
            status="complete",
        )
        reconcile(s)
        reconcile(s)
        b.refresh_from_db()
        self.assertEqual(b.state, "confirmed")

    def test_signup(self):
        self.assertEqual(self.client.get("/api/data").status_code, 403)
        d = dict(
            email="test@example.org",
            first="Ana",
            last="Ruiz",
            gender="femenino",
            side="derecha",
            phone="123456789",
            level=3,
            password="TestClub-72829!",
            is_staff=True,
        )
        res = self.client.post("/api/signup", d)
        self.assertEqual(res.status_code, 200, res.content)
        self.assertFalse(self.client.get("/api/session").json()["admin"])
        self.assertNotIn("phone", self.client.get("/api/data").json()["players"][0])
        self.assertEqual(
            self.client.post(
                "/api/book", dict(court=self.c.pk, start=self.t.isoformat())
            ).status_code,
            200,
        )

    def test_expiry(self):
        b = reserve(self.user, self.c.id, self.t)
        b.state = "pending"
        b.save()
        s = SimpleNamespace(
            client_reference_id=b.pk,
            id="test",
            amount_total=0,
            currency="eur",
            payment_status="unpaid",
            status="expired",
        )
        reconcile(s)
        self.assertFalse(Occupancy.objects.exists())
        reserve(self.user, self.c.id, self.t)

    def test_reviews(self):
        from club.services import recalculate

        players = [
            Player.objects.create(
                user=User.objects.create_user(username=str(i)),
                initial=3,
                rating=3,
                phone="123",
                gender="masculino",
                side="derecha",
            )
            for i in range(4)
        ]
        b = reserve(self.user, self.c.id, self.t)
        a, bp, c, d = players
        m = Match.objects.create(
            booking=b, a=a, b=bp, c=c, d=d, winner="AB", score="6-2 6-4"
        )
        recalculate()
        a.refresh_from_db()
        self.assertGreater(a.rating, 3)
        self.client.force_login(a.user)

        def review(p):
            return self.client.post(
                "/api/review", dict(match=m.pk, target=p.pk, value=4)
            ).status_code

        self.assertEqual(review(bp), 400)
        self.assertEqual(review(c), 200)
        self.assertEqual(review(c), 400)

    def member(self, n, rating=3):
        user = User.objects.create_user(
            username="player" + str(n), first_name="Socio" + str(n)
        )
        Player.objects.create(
            user=user,
            initial=rating,
            rating=rating,
            phone="123",
            gender="masculino",
            side="derecha",
        )
        return user

    def test_private_and_open(self):
        from .views import board
        from .services import join_game, open_game

        b = reserve(self.user, self.c.id, self.t)
        guest = self.member(1)

        def games():
            return next(
                c for c in board(self.t.date(), guest.id) if c["id"] == self.c.pk
            )["games"]

        self.assertFalse(games())
        with self.assertRaises(ValueError):
            join_game(guest, b.pk)
        with self.assertRaises(Booking.DoesNotExist):
            open_game(guest, b.pk, 2, 4)
        with self.assertRaises(ValueError):
            open_game(self.user, b.pk, 4, 2)
        open_game(self.user, b.pk, 3, 4)
        self.assertEqual(list(games()), [self.t.isoformat()])
        with self.assertRaises(ValueError):
            join_game(self.member(2, 2.999), b.pk)
        with self.assertRaises(ValueError):
            join_game(self.member(3, 4.001), b.pk)
        self.client.force_login(guest)
        self.assertEqual(
            self.client.post("/api/join-game", {"booking": b.pk}).status_code, 200
        )
        self.assertTrue(self.client.get("/api/data").json()["bookings"][0]["joined"])
        with self.assertRaises(ValueError):
            join_game(guest, b.pk)
        self.assertEqual(Occupancy.objects.count(), 3)
        self.assertEqual(Booking.objects.count(), 1)

    def test_last_place(self):
        from .services import join_game

        b = reserve(self.user, self.c.id, self.t, (3, 4))
        join_game(self.member(1, 3), b.pk)
        join_game(self.member(2, 4), b.pk)
        barrier = Barrier(2)

        def run(user):
            try:
                barrier.wait()
                join_game(user, b.pk)
                return True
            except ValueError:
                return False
            finally:
                connections.close_all()

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(run, [self.member(3), self.member(4)])), 1)
        self.assertEqual(b.guests.count(), 3)

    def test_blocked_games(self):
        from .services import join_game

        guest = self.member(1)
        for state in ("pending", "expired", "confirmed"):
            b = Booking.objects.create(
                owner=self.user,
                court=self.c,
                start=(
                    self.t
                    if state != "confirmed"
                    else timezone.now() - timedelta(days=1)
                ),
                state=state,
                cents=0,
                open_game=True,
            )
            with self.assertRaises(ValueError):
                join_game(guest, b.pk)
