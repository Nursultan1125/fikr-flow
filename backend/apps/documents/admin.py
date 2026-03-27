from django.contrib import admin
from .models import ProjectDocument


@admin.register(ProjectDocument)
class ProjectDocumentAdmin(admin.ModelAdmin):
    list_display = ['original_filename', 'project', 'document_type', 'processing_status', 'word_count', 'created_at']
    list_filter = ['document_type', 'processing_status']
    search_fields = ['original_filename', 'title', 'project__name']
    readonly_fields = ['extracted_text', 'page_count', 'word_count', 'error_message']
