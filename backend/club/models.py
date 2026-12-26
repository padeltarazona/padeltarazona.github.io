from datetime import time
from django.db import models as m
from django.contrib.auth.models import User
from django.core.validators import MinValueValidator, MaxValueValidator
from django.core.exceptions import ValidationError


class Player(m.Model):
    user = m.OneToOneField(User, on_delete=m.CASCADE)
    phone = m.CharField(max_length=25)
    side = m.CharField(
        max_length=10, choices=[("derecha", "Derecha"), ("izquierda", "Izquierda")]
    )
    gender = m.CharField(
        max_length=10, choices=[("masculino", "Masculino"), ("femenino", "Femenino")]
    )
    photo = m.ImageField(upload_to="players/", blank=True)
    initial = m.FloatField(
        default=0, validators=[MinValueValidator(0), MaxValueValidator(7)]
    )
    rating = m.FloatField(validators=[MinValueValidator(0), MaxValueValidator(7)])
    extras = m.JSONField(default=dict, blank=True)

    def __str__(self):
        return self.user.get_full_name()


class Field(m.Model):
    label = m.CharField(max_length=80, unique=True)
    required = m.BooleanField(default=False)

    def __str__(self):
        return self.label


class Court(m.Model):
    name = m.CharField(max_length=60, unique=True)
    opens = m.TimeField(default=time(8))
    closes = m.TimeField(default=time(22))
    cents = m.PositiveIntegerField(help_text="Importe en céntimos")
    enabled = m.BooleanField(default=True)

    def clean(self):
        if (
            self.opens
            and self.closes
            and (
                self.opens >= self.closes
                or any(
                    t.minute % 30 or t.second or t.microsecond
                    for t in (self.opens, self.closes)
                )
            )
        ):
            raise ValidationError("Usa horas en punto o medias y cierre posterior.")

    def __str__(self):
        return self.name


class Booking(m.Model):
    open_game = m.BooleanField(default=False)
    minimum = m.FloatField(default=0)
    maximum = m.FloatField(default=7)
    guests = m.ManyToManyField(Player, related_name="joined_games", blank=True)
    owner = m.ForeignKey(User, on_delete=m.PROTECT)
    court = m.ForeignKey(Court, on_delete=m.PROTECT)
    start = m.DateTimeField()
    cents = m.PositiveIntegerField()
    state = m.CharField(max_length=16, default="pending")
    checkout = m.CharField(max_length=255, unique=True, null=True)
    created = m.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.court} · {self.start.isoformat()}"


class Occupancy(m.Model):
    booking = m.ForeignKey(Booking, on_delete=m.CASCADE)
    court = m.ForeignKey(Court, on_delete=m.PROTECT)
    start = m.DateTimeField()

    class Meta:
        constraints = [
            m.UniqueConstraint(fields=["court", "start"], name="single_slot")
        ]


class Tournament(m.Model):
    title = m.CharField(max_length=120)
    date = m.DateField()
    details = m.TextField()
    players = m.ManyToManyField(Player, blank=True)

    def __str__(self):
        return self.title


class Notice(m.Model):
    tournament = m.ForeignKey(Tournament, on_delete=m.CASCADE)
    user = m.ForeignKey(User, on_delete=m.CASCADE)
    sent = m.BooleanField(default=False)

    class Meta:
        unique_together = ("user", "tournament")


class Match(m.Model):
    booking = m.OneToOneField(Booking, on_delete=m.PROTECT)
    tournament = m.ForeignKey(Tournament, on_delete=m.PROTECT, null=True, blank=True)
    a = m.ForeignKey(Player, on_delete=m.PROTECT, related_name="+")
    b = m.ForeignKey(Player, on_delete=m.PROTECT, related_name="+")
    c = m.ForeignKey(Player, on_delete=m.PROTECT, related_name="+")
    d = m.ForeignKey(Player, on_delete=m.PROTECT, related_name="+")
    score = m.CharField(max_length=70, blank=True)
    winner = m.CharField(max_length=2, choices=[("AB", "AB"), ("CD", "CD")], blank=True)

    def clean(self):
        if len({self.a_id, self.b_id, self.c_id, self.d_id}) != 4 or bool(
            self.score
        ) != bool(self.winner):
            raise ValidationError("Cuatro jugadores distintos y marcador con ganador.")
        if self.booking_id and self.booking.state != "confirmed":
            raise ValidationError("Reserva sin confirmar.")

    def ids(self):
        return [self.a_id, self.b_id, self.c_id, self.d_id]


class Review(m.Model):
    match = m.ForeignKey(Match, on_delete=m.CASCADE)
    author = m.ForeignKey(Player, on_delete=m.CASCADE, related_name="+")
    target = m.ForeignKey(Player, on_delete=m.CASCADE)
    value = m.IntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])

    class Meta:
        unique_together = ("match", "author", "target")
