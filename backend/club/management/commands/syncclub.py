from django.core.management.base import BaseCommand
from club.models import Notice, Booking
from club.services import reconcile, checkout, stripe
from django.core.mail import send_mail
from django.conf import settings
from django.utils import timezone
from datetime import timedelta


class Command(BaseCommand):
    def handle(self, **kwargs):
        for b in Booking.objects.filter(
            state="pending", created__lt=timezone.now() - timedelta(minutes=1)
        ):
            try:
                if b.checkout:
                    reconcile(stripe.checkout.Session.retrieve(b.checkout))
                elif b.created > timezone.now() - timedelta(minutes=4):
                    reconcile(checkout(b))
                else:
                    self.stderr.write(f"Revisar manualmente reserva {b.pk} en Stripe")
            except stripe.StripeError:
                self.stderr.write(f"Error Stripe {b.pk}")
        if settings.EMAIL_HOST == "localhost":
            return
        for n in Notice.objects.filter(sent=False, user__is_active=True):
            t = n.tournament
            if send_mail(
                "Pádel Tarazona · " + t.title,
                f"{t.date:%d/%m/%Y}\n{t.details}",
                settings.DEFAULT_FROM_EMAIL,
                [n.user.email],
            ):
                n.sent = True
                n.save()
