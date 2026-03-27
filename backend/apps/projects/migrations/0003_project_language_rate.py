from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0002_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='project',
            name='preferred_language',
            field=models.CharField(
                choices=[('ru', 'Русский'), ('en', 'English')],
                default='ru', max_length=5,
            ),
        ),
        migrations.AddField(
            model_name='project',
            name='developer_rate',
            field=models.DecimalField(
                blank=True, decimal_places=2, max_digits=8, null=True,
                help_text='Default developer hourly rate in USD',
            ),
        ),
        migrations.AddField(
            model_name='project',
            name='hourly_rates_by_role',
            field=models.JSONField(
                blank=True, default=dict,
                help_text='Per-role hourly rates: {"developer": 50, "designer": 40, "qa": 35}',
            ),
        ),
    ]
