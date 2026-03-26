from django.contrib import admin
from .models import AudioFile


@admin.register(AudioFile)
class AudioFileAdmin(admin.ModelAdmin):
    list_display = ['meeting_title', 'project', 'processing_status', 'duration_seconds', 'created_at']
    list_filter = ['processing_status']
    readonly_fields = ['transcript', 'extracted_tasks_data', 'processing_status']
