from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django.conf import settings
from .models import AudioFile
from .serializers import AudioFileSerializer, AudioFileListSerializer
from apps.ai_analysis.tasks import process_audio_task


class AudioFileViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible_projects = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        return AudioFile.objects.filter(project__in=accessible_projects)

    def get_serializer_class(self):
        if self.action == 'list':
            return AudioFileListSerializer
        return AudioFileSerializer

    def perform_create(self, serializer):
        audio_file = serializer.save()
        engine = self.request.data.get('engine', 'whisper')  # whisper | gemini
        process_audio_task.delay(
            str(audio_file.id),
            str(audio_file.project_id),
            audio_file.auto_create_tasks,
            engine,
        )

    @action(detail=True, methods=['post'], url_path='reprocess')
    def reprocess(self, request, pk=None):
        audio_file = self.get_object()
        engine = request.data.get('engine', audio_file.transcription_engine or 'whisper')

        audio_file.processing_status = AudioFile.ProcessingStatus.UPLOADED
        audio_file.transcript = ''
        audio_file.transcript_segments = []
        audio_file.extracted_tasks_data = {}
        audio_file.error_message = ''
        audio_file.detected_language = ''
        audio_file.whisper_model = ''
        audio_file.save()

        process_audio_task.delay(
            str(audio_file.id),
            str(audio_file.project_id),
            request.data.get('auto_create_tasks', audio_file.auto_create_tasks),
            engine,
        )
        return Response({'detail': f'Reprocessing started with engine: {engine}.'})

    @action(detail=True, methods=['get'], url_path='status')
    def check_status(self, request, pk=None):
        audio_file = self.get_object()
        return Response({
            'id': str(audio_file.id),
            'processing_status': audio_file.processing_status,
            'transcription_engine': audio_file.transcription_engine,
            'whisper_model': audio_file.whisper_model,
            'detected_language': audio_file.detected_language,
            'duration_seconds': audio_file.duration_seconds,
            'has_transcript': bool(audio_file.transcript),
            'has_tasks': bool(audio_file.extracted_tasks_data),
            'error_message': audio_file.error_message,
        })

    @action(detail=False, methods=['get'], url_path='whisper-info')
    def whisper_info(self, request):
        """Return current Whisper config and available models."""
        return Response({
            'current_model': getattr(settings, 'WHISPER_MODEL', 'small'),
            'device': getattr(settings, 'WHISPER_DEVICE', 'cpu'),
            'available_models': ['tiny', 'base', 'small', 'medium', 'large', 'large-v2', 'large-v3'],
            'model_info': {
                'tiny':     {'params': '39M',   'ram': '~1 GB',  'speed': 'fastest'},
                'base':     {'params': '74M',   'ram': '~1 GB',  'speed': 'fast'},
                'small':    {'params': '244M',  'ram': '~2 GB',  'speed': 'good'},
                'medium':   {'params': '769M',  'ram': '~5 GB',  'speed': 'slower'},
                'large':    {'params': '1.5B',  'ram': '~10 GB', 'speed': 'slowest'},
                'large-v3': {'params': '1.5B',  'ram': '~10 GB', 'speed': 'slowest, best quality'},
            },
        })
