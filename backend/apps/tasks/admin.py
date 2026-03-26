from django.contrib import admin
from .models import Epic, Task, SubTask, TaskComment


class SubTaskInline(admin.TabularInline):
    model = SubTask
    extra = 0


@admin.register(Epic)
class EpicAdmin(admin.ModelAdmin):
    list_display = ['title', 'project', 'status', 'complexity_score', 'estimated_hours', 'tasks_count']
    list_filter = ['status', 'project']
    search_fields = ['title', 'description']


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ['title', 'project', 'epic', 'status', 'priority', 'assigned_to', 'estimated_hours', 'due_date']
    list_filter = ['status', 'priority', 'task_type']
    search_fields = ['title', 'description']
    inlines = [SubTaskInline]


@admin.register(SubTask)
class SubTaskAdmin(admin.ModelAdmin):
    list_display = ['title', 'task', 'status', 'assigned_to', 'estimated_hours']
    list_filter = ['status']
