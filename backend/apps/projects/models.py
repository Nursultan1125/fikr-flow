import uuid
from django.db import models
from django.conf import settings
from django.utils import timezone


class Project(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'draft', 'Draft'
        ACTIVE = 'active', 'Active'
        IN_PROGRESS = 'in_progress', 'In Progress'
        ON_HOLD = 'on_hold', 'On Hold'
        COMPLETED = 'completed', 'Completed'
        CANCELLED = 'cancelled', 'Cancelled'

    class Priority(models.TextChoices):
        LOW = 'low', 'Low'
        MEDIUM = 'medium', 'Medium'
        HIGH = 'high', 'High'
        CRITICAL = 'critical', 'Critical'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    priority = models.CharField(max_length=20, choices=Priority.choices, default=Priority.MEDIUM)

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='owned_projects'
    )

    # TZ / Specification
    technical_spec = models.TextField(blank=True, help_text='Full technical specification or TZ')
    tech_stack = models.JSONField(default=list, blank=True, help_text='List of technologies used')

    # Partial implementation support
    is_partially_implemented = models.BooleanField(default=False)
    existing_implementation_notes = models.TextField(blank=True)
    completion_percentage = models.IntegerField(default=0)

    # Sharing
    share_token = models.UUIDField(default=uuid.uuid4, unique=True)
    is_public = models.BooleanField(default=False)

    # Language preference for AI output
    class Language(models.TextChoices):
        RUSSIAN = 'ru', 'Русский'
        ENGLISH = 'en', 'English'

    preferred_language = models.CharField(
        max_length=5, choices=Language.choices, default=Language.RUSSIAN
    )

    # Developer hourly rate ($/hour for cost estimation)
    developer_rate = models.DecimalField(
        max_digits=8, decimal_places=2, null=True, blank=True,
        help_text='Default developer hourly rate in USD'
    )
    hourly_rates_by_role = models.JSONField(
        default=dict, blank=True,
        help_text='Per-role hourly rates: {"developer": 50, "designer": 40, "qa": 35}'
    )

    # Budget & Timeline
    budget_min = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    budget_max = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=10, default='USD')
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'projects'
        ordering = ['-created_at']

    def __str__(self):
        return self.name

    @property
    def members_count(self):
        return self.members.count()


class ProjectMember(models.Model):
    class MemberRole(models.TextChoices):
        OWNER = 'owner', 'Owner'
        PROJECT_MANAGER = 'pm', 'Project Manager'
        DEVELOPER = 'developer', 'Developer'
        DESIGNER = 'designer', 'Designer'
        QA = 'qa', 'QA Engineer'
        CLIENT = 'client', 'Client'
        VIEWER = 'viewer', 'Viewer'

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='members')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='project_memberships'
    )
    role = models.CharField(max_length=20, choices=MemberRole.choices, default=MemberRole.DEVELOPER)
    joined_at = models.DateTimeField(auto_now_add=True)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sent_invitations'
    )

    class Meta:
        db_table = 'project_members'
        unique_together = [('project', 'user')]

    def __str__(self):
        return f"{self.user.email} - {self.project.name} ({self.role})"


class ProjectInvitation(models.Model):
    class InvitationStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        ACCEPTED = 'accepted', 'Accepted'
        DECLINED = 'declined', 'Declined'
        EXPIRED = 'expired', 'Expired'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='invitations')
    email = models.EmailField()
    role = models.CharField(max_length=20, choices=ProjectMember.MemberRole.choices, default=ProjectMember.MemberRole.DEVELOPER)
    invited_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    token = models.UUIDField(default=uuid.uuid4, unique=True)
    status = models.CharField(max_length=20, choices=InvitationStatus.choices, default=InvitationStatus.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'project_invitations'

    def __str__(self):
        return f"Invite {self.email} to {self.project.name}"


class SpecDocument(models.Model):
    """Uploaded DOCX/PDF document attached to a project as source material for TZ."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='spec_documents')
    file = models.FileField(upload_to='spec_documents/')
    original_filename = models.CharField(max_length=255)
    file_size_bytes = models.BigIntegerField(null=True, blank=True)
    extracted_text = models.TextField(blank=True, help_text='Text extracted from the document')
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'spec_documents'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.original_filename} — {self.project.name}"
