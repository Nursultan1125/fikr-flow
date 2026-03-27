import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0003_project_language_rate'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            # Table already exists in DB — skip DDL, only update Django state
            database_operations=[],
            state_operations=[
                migrations.CreateModel(
                    name='SpecDocument',
                    fields=[
                        ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                        ('file', models.FileField(upload_to='spec_documents/')),
                        ('original_filename', models.CharField(max_length=255)),
                        ('file_size_bytes', models.BigIntegerField(blank=True, null=True)),
                        ('extracted_text', models.TextField(blank=True, help_text='Text extracted from the document')),
                        ('created_at', models.DateTimeField(auto_now_add=True)),
                        ('project', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='spec_documents', to='projects.project')),
                        ('uploaded_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL)),
                    ],
                    options={
                        'db_table': 'spec_documents',
                        'ordering': ['-created_at'],
                    },
                ),
            ],
        ),
    ]
