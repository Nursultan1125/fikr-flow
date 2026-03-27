import uuid
from django.db import models
from apps.projects.models import Project


class ProjectAnalysis(models.Model):
    class AnalysisStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        PROCESSING = 'processing', 'Processing'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='analyses')
    status = models.CharField(max_length=20, choices=AnalysisStatus.choices, default=AnalysisStatus.PENDING)

    # Complexity
    overall_complexity = models.IntegerField(default=0, help_text='1-10 complexity score')
    complexity_breakdown = models.JSONField(default=dict)
    complexity_explanation = models.TextField(blank=True)

    # Time estimation
    total_hours_min = models.FloatField(default=0)
    total_hours_max = models.FloatField(default=0)
    hours_breakdown = models.JSONField(default=dict, help_text='Hours by category/epic')

    # Team
    recommended_team_size_min = models.IntegerField(default=1)
    recommended_team_size_max = models.IntegerField(default=1)
    team_composition = models.JSONField(default=list, help_text='List of roles and counts')
    recommended_stack = models.JSONField(default=list)

    # Budget
    price_min = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    price_max = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    price_currency = models.CharField(max_length=10, default='USD')
    price_breakdown = models.JSONField(default=dict)

    # Timeline
    timeline_days_min = models.IntegerField(default=0)
    timeline_days_max = models.IntegerField(default=0)
    timeline_breakdown = models.JSONField(default=dict)
    suggested_milestones = models.JSONField(default=list)

    # Risks & recommendations
    risks = models.JSONField(default=list)
    recommendations = models.JSONField(default=list)

    # Executive summary (short text for the client)
    executive_summary = models.TextField(blank=True)

    # Raw AI output
    raw_analysis = models.TextField(blank=True)
    ai_model_used = models.CharField(max_length=100, default='gemini-pro')

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    error_message = models.TextField(blank=True)

    class Meta:
        db_table = 'project_analyses'
        ordering = ['-created_at']

    def __str__(self):
        return f"Analysis for {self.project.name} ({self.status})"
