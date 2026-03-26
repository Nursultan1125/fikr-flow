import uuid
from django.db import models
from django.conf import settings
from apps.projects.models import Project


class AudioFile(models.Model):
    class ProcessingStatus(models.TextChoices):
        UPLOADED = 'uploaded', 'Uploaded'
        PROCESSING = 'processing', 'Processing'
        TRANSCRIBED = 'transcribed', 'Transcribed'
        EXTRACTING = 'extracting', 'Extracting Tasks'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'

    class TranscriptionEngine(models.TextChoices):
        WHISPER = 'whisper', 'Whisper (Local)'
        GEMINI = 'gemini', 'Gemini (Cloud)'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='audio_files')
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)

    file = models.FileField(upload_to='audio/')
    original_filename = models.CharField(max_length=255, blank=True)
    duration_seconds = models.FloatField(null=True, blank=True)
    file_size_bytes = models.BigIntegerField(null=True, blank=True)

    processing_status = models.CharField(
        max_length=20, choices=ProcessingStatus.choices, default=ProcessingStatus.UPLOADED
    )

    # Transcription
    transcription_engine = models.CharField(
        max_length=20,
        choices=TranscriptionEngine.choices,
        default=TranscriptionEngine.WHISPER,
    )
    whisper_model = models.CharField(max_length=30, blank=True)   # e.g. "small", "medium"
    detected_language = models.CharField(max_length=10, blank=True)
    transcript = models.TextField(blank=True)
    transcript_segments = models.JSONField(default=list, blank=True)

    # Task extraction
    extracted_tasks_data = models.JSONField(default=dict, blank=True)
    auto_create_tasks = models.BooleanField(default=True)

    error_message = models.TextField(blank=True)

    meeting_date = models.DateField(null=True, blank=True)
    meeting_title = models.CharField(max_length=255, blank=True)
    participants = models.JSONField(default=list, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'audio_files'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.meeting_title or self.original_filename} — {self.project.name}"
