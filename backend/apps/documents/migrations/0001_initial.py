import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('projects', '0002_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='ProjectDocument',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('file', models.FileField(upload_to='documents/')),
                ('original_filename', models.CharField(blank=True, max_length=255)),
                ('document_type', models.CharField(
                    choices=[('pdf', 'PDF'), ('docx', 'Word Document'), ('doc', 'Word Document (Legacy)'), ('txt', 'Plain Text'), ('other', 'Other')],
                    default='other', max_length=10
                )),
                ('file_size_bytes', models.BigIntegerField(blank=True, null=True)),
                ('processing_status', models.CharField(
                    choices=[('uploaded', 'Uploaded'), ('processing', 'Processing'), ('completed', 'Completed'), ('failed', 'Failed')],
                    default='uploaded', max_length=20
                )),
                ('extracted_text', models.TextField(blank=True)),
                ('page_count', models.IntegerField(blank=True, null=True)),
                ('word_count', models.IntegerField(blank=True, null=True)),
                ('title', models.CharField(blank=True, max_length=255)),
                ('description', models.TextField(blank=True)),
                ('error_message', models.TextField(blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('project', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='documents', to='projects.project'
                )),
                ('uploaded_by', models.ForeignKey(
                    null=True, on_delete=django.db.models.deletion.SET_NULL,
                    to=settings.AUTH_USER_MODEL
                )),
            ],
            options={'db_table': 'project_documents', 'ordering': ['-created_at']},
        ),
    ]
