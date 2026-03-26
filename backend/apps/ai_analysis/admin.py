from django.contrib import admin
from .models import ProjectAnalysis


@admin.register(ProjectAnalysis)
class ProjectAnalysisAdmin(admin.ModelAdmin):
    list_display = ['project', 'status', 'overall_complexity', 'price_min', 'price_max', 'timeline_days_min', 'timeline_days_max', 'created_at']
    list_filter = ['status']
    readonly_fields = ['created_at', 'updated_at']
