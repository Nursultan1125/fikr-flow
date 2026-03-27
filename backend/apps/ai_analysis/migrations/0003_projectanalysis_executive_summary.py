from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('ai_analysis', '0002_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='projectanalysis',
            name='executive_summary',
            field=models.TextField(blank=True),
        ),
    ]
