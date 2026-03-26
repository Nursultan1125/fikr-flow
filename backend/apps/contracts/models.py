import uuid
from django.db import models
from django.conf import settings
from apps.projects.models import Project


class Contract(models.Model):
    class ContractStatus(models.TextChoices):
        DRAFT = 'draft', 'Draft'
        PENDING_REVIEW = 'pending_review', 'Pending Review'
        APPROVED = 'approved', 'Approved'
        SIGNED = 'signed', 'Signed'
        REJECTED = 'rejected', 'Rejected'
        EXPIRED = 'expired', 'Expired'
        FAILED = 'failed', 'Generation Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='contracts')
    status = models.CharField(max_length=20, choices=ContractStatus.choices, default=ContractStatus.DRAFT)

    # Parties
    client_name = models.CharField(max_length=255, blank=True)
    client_email = models.EmailField(blank=True)
    client_company = models.CharField(max_length=255, blank=True)
    developer_name = models.CharField(max_length=255, blank=True)
    developer_email = models.EmailField(blank=True)
    developer_company = models.CharField(max_length=255, blank=True)

    # Content
    content = models.TextField(blank=True, help_text='Markdown formatted contract')
    version = models.IntegerField(default=1)

    # Signatures
    client_signed_at = models.DateTimeField(null=True, blank=True)
    developer_signed_at = models.DateTimeField(null=True, blank=True)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'contracts'
        ordering = ['-created_at']

    def __str__(self):
        return f"Contract for {self.project.name} v{self.version} ({self.status})"
