from django.db import migrations


def create_group(apps, schema_editor):
    apps.get_model("auth", "Group").objects.get_or_create(name="Profesor")


class Migration(migrations.Migration):
    dependencies = [("club", "0002_player_initial")]
    operations = [migrations.RunPython(create_group, migrations.RunPython.noop)]
