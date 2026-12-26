from django.contrib import admin
from django.urls import path
from club import views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/stripe", views.webhook),
    path("api/photo/<int:pk>", views.photo),
    path("api/<str:action>", views.api),
]
