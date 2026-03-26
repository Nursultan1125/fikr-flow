from rest_framework import serializers
from .models import AudioFile


class AudioFileSerializer(serializers.ModelSerializer):
    class Meta:
        model = AudioFile
        fields = [
            'id', 'project', 'uploaded_by',
            'file', 'original_filename', 'duration_seconds', 'file_size_bytes',
            'processing_status',
            'transcription_engine', 'whisper_model', 'detected_language',
            'transcript', 'transcript_segments', 'extracted_tasks_data',
            'auto_create_tasks', 'error_message',
            'meeting_date', 'meeting_title', 'participants',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'uploaded_by', 'processing_status',
            'whisper_model', 'detected_language',
            'transcript', 'transcript_segments', 'extracted_tasks_data',
            'error_message', 'created_at', 'updated_at',
        ]

    def create(self, validated_data):
        request = self.context['request']
        file = validated_data.get('file')
        if file:
            validated_data['original_filename'] = file.name
            validated_data['file_size_bytes'] = file.size
        return AudioFile.objects.create(uploaded_by=request.user, **validated_data)


class AudioFileListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for list view (no heavy transcript field)."""
    class Meta:
        model = AudioFile
        fields = [
            'id', 'project', 'original_filename', 'meeting_title',
            'processing_status', 'transcription_engine', 'whisper_model',
            'detected_language', 'duration_seconds', 'file_size_bytes',
            'auto_create_tasks', 'meeting_date', 'created_at',
        ]
