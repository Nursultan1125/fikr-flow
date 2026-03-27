from rest_framework import serializers
from .models import ProjectDocument


class ProjectDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectDocument
        fields = [
            'id', 'project', 'uploaded_by',
            'file', 'original_filename', 'document_type', 'file_size_bytes',
            'processing_status', 'extracted_text',
            'page_count', 'word_count',
            'title', 'description', 'error_message',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'uploaded_by', 'document_type',
            'processing_status', 'extracted_text',
            'page_count', 'word_count', 'error_message',
            'created_at', 'updated_at',
        ]

    def create(self, validated_data):
        request = self.context['request']
        file = validated_data.get('file')
        if file:
            validated_data['original_filename'] = file.name
            validated_data['file_size_bytes'] = file.size
            validated_data['document_type'] = ProjectDocument.detect_type(file.name)
        return ProjectDocument.objects.create(uploaded_by=request.user, **validated_data)


class ProjectDocumentListSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectDocument
        fields = [
            'id', 'project', 'original_filename', 'document_type',
            'file_size_bytes', 'processing_status',
            'page_count', 'word_count', 'title', 'created_at',
        ]
