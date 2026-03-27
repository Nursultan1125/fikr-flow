import uuid
from django.db import models
from django.conf import settings
from apps.projects.models import Project


class ProjectDocument(models.Model):
    class DocumentType(models.TextChoices):
        PDF = 'pdf', 'PDF'
        DOCX = 'docx', 'Word Document'
        DOC = 'doc', 'Word Document (Legacy)'
        TXT = 'txt', 'Plain Text'
        OTHER = 'other', 'Other'

    class ProcessingStatus(models.TextChoices):
        UPLOADED = 'uploaded', 'Uploaded'
        PROCESSING = 'processing', 'Processing'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='documents')
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True
    )

    file = models.FileField(upload_to='documents/')
    original_filename = models.CharField(max_length=255, blank=True)
    document_type = models.CharField(
        max_length=10, choices=DocumentType.choices, default=DocumentType.OTHER
    )
    file_size_bytes = models.BigIntegerField(null=True, blank=True)

    processing_status = models.CharField(
        max_length=20, choices=ProcessingStatus.choices, default=ProcessingStatus.UPLOADED
    )

    # Extracted text content
    extracted_text = models.TextField(blank=True)
    page_count = models.IntegerField(null=True, blank=True)
    word_count = models.IntegerField(null=True, blank=True)

    # LangChain-generated summary (cached to avoid re-spending tokens)
    summary = models.TextField(
        blank=True,
        help_text='LangChain map_reduce summary — used instead of full text to save tokens'
    )

    # Optional metadata
    title = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    error_message = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'project_documents'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.original_filename} — {self.project.name}"

    @classmethod
    def detect_type(cls, filename: str) -> str:
        ext = filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
        mapping = {'pdf': cls.DocumentType.PDF, 'docx': cls.DocumentType.DOCX,
                   'doc': cls.DocumentType.DOC, 'txt': cls.DocumentType.TXT}
        return mapping.get(ext, cls.DocumentType.OTHER)
