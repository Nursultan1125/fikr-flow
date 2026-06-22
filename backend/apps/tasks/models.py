import uuid
from django.db import models
from django.conf import settings
from apps.projects.models import Project


class Epic(models.Model):
    class Status(models.TextChoices):
        TODO = 'todo', 'To Do'
        IN_PROGRESS = 'in_progress', 'In Progress'
        DONE = 'done', 'Done'
        BLOCKED = 'blocked', 'Blocked'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='epics')
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.TODO)
    complexity_score = models.IntegerField(default=1, help_text='1-10 complexity scale')
    estimated_hours = models.FloatField(default=0)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    order = models.IntegerField(default=0)
    color = models.CharField(max_length=7, default='#6366f1')

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'epics'
        ordering = ['order', 'created_at']

    def __str__(self):
        return f"[{self.project.name}] {self.title}"

    @property
    def tasks_count(self):
        return self.tasks.count()

    @property
    def completed_tasks_count(self):
        return self.tasks.filter(status='done').count()


class Task(models.Model):
    class Status(models.TextChoices):
        BACKLOG = 'backlog', 'Backlog'
        TODO = 'todo', 'To Do'
        IN_PROGRESS = 'in_progress', 'In Progress'
        REVIEW = 'review', 'In Review'
        TESTING = 'testing', 'Testing'
        DONE = 'done', 'Done'
        BLOCKED = 'blocked', 'Blocked'

    class Priority(models.TextChoices):
        LOW = 'low', 'Low'
        MEDIUM = 'medium', 'Medium'
        HIGH = 'high', 'High'
        CRITICAL = 'critical', 'Critical'

    class TaskType(models.TextChoices):
        FEATURE = 'feature', 'Feature'
        BUG = 'bug', 'Bug Fix'
        IMPROVEMENT = 'improvement', 'Improvement'
        RESEARCH = 'research', 'Research'
        DESIGN = 'design', 'Design'
        DEVOPS = 'devops', 'DevOps'
        DOCUMENTATION = 'documentation', 'Documentation'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='tasks')
    epic = models.ForeignKey(Epic, on_delete=models.SET_NULL, null=True, blank=True, related_name='tasks')

    title = models.CharField(max_length=500)
    description = models.TextField(blank=True)
    task_type = models.CharField(max_length=20, choices=TaskType.choices, default=TaskType.FEATURE)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.TODO)
    priority = models.CharField(max_length=20, choices=Priority.choices, default=Priority.MEDIUM)

    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='assigned_tasks'
    )

    # Estimation
    complexity_score = models.IntegerField(default=1, help_text='1-10 complexity scale')
    estimated_hours = models.FloatField(default=0)
    actual_hours = models.FloatField(default=0)
    story_points = models.IntegerField(default=0)

    # Required tech
    required_stack = models.JSONField(default=list, blank=True)
    required_role = models.CharField(max_length=50, blank=True)

    # Timeline
    start_date = models.DateField(null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)

    # Ordering
    order = models.IntegerField(default=0)
    tags = models.JSONField(default=list, blank=True)

    # Estimate management — user can exclude a task from cost/time calculation
    included_in_estimate = models.BooleanField(
        default=True,
        help_text='If False, task is not counted in project cost/time estimation'
    )

    # AI-generated technical description (multi-step LLM analysis)
    technical_description = models.TextField(blank=True)
    description_status = models.CharField(
        max_length=20,
        choices=[
            ('idle', 'Idle'),
            ('processing', 'Processing'),
            ('completed', 'Completed'),
            ('failed', 'Failed'),
        ],
        default='idle',
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'tasks'
        ordering = ['order', 'priority', 'created_at']

    def __str__(self):
        return self.title


class SubTask(models.Model):
    class Status(models.TextChoices):
        TODO = 'todo', 'To Do'
        IN_PROGRESS = 'in_progress', 'In Progress'
        DONE = 'done', 'Done'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='subtasks')
    title = models.CharField(max_length=500)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.TODO)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='assigned_subtasks'
    )
    estimated_hours = models.FloatField(default=0)
    order = models.IntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'subtasks'
        ordering = ['order', 'created_at']

    def __str__(self):
        return f"[{self.task.title}] {self.title}"


class TaskComment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'task_comments'
        ordering = ['created_at']
