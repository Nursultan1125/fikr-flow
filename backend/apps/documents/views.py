from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from .models import ProjectDocument
from .serializers import ProjectDocumentSerializer, ProjectDocumentListSerializer
from .tasks import process_document_task


class ProjectDocumentViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filterset_fields = ['project', 'document_type', 'processing_status']
    search_fields = ['original_filename', 'title', 'description']

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        return ProjectDocument.objects.filter(project__in=accessible)

    def get_serializer_class(self):
        if self.action == 'list':
            return ProjectDocumentListSerializer
        return ProjectDocumentSerializer

    def perform_create(self, serializer):
        doc = serializer.save()
        process_document_task.delay(str(doc.id))

    @action(detail=True, methods=['get'], url_path='status')
    def check_status(self, request, pk=None):
        doc = self.get_object()
        return Response({
            'id': str(doc.id),
            'processing_status': doc.processing_status,
            'document_type': doc.document_type,
            'page_count': doc.page_count,
            'word_count': doc.word_count,
            'has_text': bool(doc.extracted_text),
            'error_message': doc.error_message,
        })

    @action(detail=True, methods=['post'], url_path='reprocess')
    def reprocess(self, request, pk=None):
        doc = self.get_object()
        doc.processing_status = ProjectDocument.ProcessingStatus.UPLOADED
        doc.extracted_text = ''
        doc.error_message = ''
        doc.save()
        process_document_task.delay(str(doc.id))
        return Response({'detail': 'Reprocessing started.'})

    @action(detail=True, methods=['get'], url_path='text')
    def get_text(self, request, pk=None):
        doc = self.get_object()
        return Response({'id': str(doc.id), 'text': doc.extracted_text})
