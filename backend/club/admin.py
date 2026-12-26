from django.contrib import admin
from .models import Booking, Court, Player, Field, Match, Tournament, Notice
from .services import recalculate

admin.site.site_header = "Pádel Tarazona"
admin.site.register([Court, Field])


@admin.register(Player)
class Players(admin.ModelAdmin):
    readonly_fields = ("rating",)

    def save_model(self, request, obj, form, change):
        obj.rating = obj.initial
        obj.save()
        recalculate()


@admin.register(Booking)
class Reservations(admin.ModelAdmin):
    list_display = ("court", "start", "owner", "state", "cents")
    list_filter = ("court", "state")

    def has_add_permission(self, r):
        return False

    def has_change_permission(self, r, obj=None):
        return False

    def has_delete_permission(self, r, obj=None):
        return False


@admin.register(Match)
class Games(admin.ModelAdmin):
    list_display = ("booking", "tournament", "score", "winner")

    def save_model(self, r, obj, form, change):
        if change and set(form.changed_data).intersection({"a", "b", "c", "d"}):
            obj.review_set.all().delete()
        obj.save()
        recalculate()

    def has_delete_permission(self, r, obj=None):
        return False


@admin.register(Tournament)
class Events(admin.ModelAdmin):
    def save_model(self, r, obj, form, change):
        obj.save()
        if not change:
            Notice.objects.bulk_create(
                [
                    Notice(user_id=i, tournament=obj)
                    for i in Player.objects.filter(user__is_active=True).values_list(
                        "user_id", flat=True
                    )
                ]
            )
