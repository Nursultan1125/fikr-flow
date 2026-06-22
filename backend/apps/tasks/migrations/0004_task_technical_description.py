from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('tasks', '0003_task_included_in_estimate'),
    ]

    operations = [
        migrations.AddField(
            model_name='task',
            name='technical_description',
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name='task',
            name='description_status',
            field=models.CharField(
                choices=[
                    ('idle', 'Idle'),
                    ('processing', 'Processing'),
                    ('completed', 'Completed'),
                    ('failed', 'Failed'),
                ],
                default='idle',
                max_length=20,
            ),
        ),
    ]
