from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('tasks', '0002_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='task',
            name='included_in_estimate',
            field=models.BooleanField(
                default=True,
                help_text='If False, task is not counted in project cost/time estimation',
            ),
        ),
    ]
