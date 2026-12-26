from django.conf import settings
from django.db import migrations


def crear_pistas(apps, schema_editor):
    pistas = apps.get_model("club", "Court").objects.using(schema_editor.connection.alias)
    if not pistas.exists():
        for numero in range(1, 4):
            pistas.create(name=f"Pista {numero}", cents=0, enabled=settings.DEBUG)


class Migration(migrations.Migration):
    dependencies = [("club", "0003_profesor")]
    operations = [migrations.RunPython(crear_pistas, migrations.RunPython.noop)]
