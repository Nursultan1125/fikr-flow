import json
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django.db.models import Q
from django.utils import timezone
from .models import Project, ProjectMember, ProjectInvitation, SpecDocument
from .serializers import (
    ProjectListSerializer, ProjectDetailSerializer,
    ProjectCreateUpdateSerializer, ProjectMemberSerializer, ProjectInvitationSerializer,
    SpecDocumentSerializer,
)
from .permissions import IsProjectMember, IsProjectOwnerOrPM
from .document_parser import extract_text, SUPPORTED_EXTENSIONS


class ProjectViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['status', 'priority', 'is_partially_implemented']
    search_fields = ['name', 'description']
    ordering_fields = ['created_at', 'name', 'status']

    def get_queryset(self):
        user = self.request.user
        return Project.objects.filter(
            Q(owner=user) | Q(members__user=user) | Q(is_public=True)
        ).distinct().select_related('owner').prefetch_related('members__user')

    def get_serializer_class(self):
        if self.action == 'list':
            return ProjectListSerializer
        if self.action in ['create', 'update', 'partial_update']:
            return ProjectCreateUpdateSerializer
        return ProjectDetailSerializer

    def get_permissions(self):
        if self.action in ['update', 'partial_update', 'destroy']:
            return [permissions.IsAuthenticated(), IsProjectOwnerOrPM()]
        return [permissions.IsAuthenticated()]

    @action(detail=True, methods=['get'], url_path='members')
    def members(self, request, pk=None):
        project = self.get_object()
        serializer = ProjectMemberSerializer(project.members.all(), many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='members/add')
    def add_member(self, request, pk=None):
        project = self.get_object()
        self.check_object_permissions(request, project)
        serializer = ProjectMemberSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        member, created = ProjectMember.objects.get_or_create(
            project=project,
            user=serializer.validated_data['user'],
            defaults={
                'role': serializer.validated_data.get('role', ProjectMember.MemberRole.DEVELOPER),
                'invited_by': request.user,
            }
        )
        if not created:
            return Response({'detail': 'User is already a member.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response(ProjectMemberSerializer(member).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='members/(?P<user_id>[^/.]+)/remove')
    def remove_member(self, request, pk=None, user_id=None):
        project = self.get_object()
        self.check_object_permissions(request, project)
        ProjectMember.objects.filter(project=project, user_id=user_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['post'], url_path='invite')
    def invite(self, request, pk=None):
        project = self.get_object()
        serializer = ProjectInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation = ProjectInvitation.objects.create(
            project=project,
            invited_by=request.user,
            **serializer.validated_data
        )
        return Response(ProjectInvitationSerializer(invitation).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='share')
    def share_link(self, request, pk=None):
        project = self.get_object()
        share_url = request.build_absolute_uri(f'/api/v1/projects/shared/{project.share_token}/')
        return Response({'share_url': share_url, 'share_token': str(project.share_token)})

    @action(detail=True, methods=['post'], url_path='regenerate-share-token')
    def regenerate_share_token(self, request, pk=None):
        import uuid
        project = self.get_object()
        project.share_token = uuid.uuid4()
        project.save(update_fields=['share_token'])
        return Response({'share_token': str(project.share_token)})

    @action(detail=False, methods=['get'], url_path='shared/(?P<token>[^/.]+)',
            permission_classes=[permissions.AllowAny])
    def shared_project(self, request, token=None):
        try:
            project = Project.objects.get(share_token=token)
            return Response(ProjectDetailSerializer(project, context={'request': request}).data)
        except Project.DoesNotExist:
            return Response({'detail': 'Invalid share link.'}, status=status.HTTP_404_NOT_FOUND)

    @action(detail=False, methods=['post'], url_path='parse-document',
            parser_classes=[MultiPartParser, FormParser])
    def parse_document(self, request):
        """Parse a DOCX or PDF and return its text without saving."""
        uploaded = request.FILES.get('file')
        if not uploaded:
            return Response({'detail': 'No file provided.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            text = extract_text(uploaded, uploaded.name)
        except ValueError as e:
            return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({'detail': f'Failed to parse file: {e}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response({'text': text, 'filename': uploaded.name})

    @action(detail=True, methods=['post'], url_path='upload-spec',
            parser_classes=[MultiPartParser, FormParser])
    def upload_spec(self, request, pk=None):
        """Parse a DOCX or PDF and optionally save text to project.technical_spec."""
        project = self.get_object()
        uploaded = request.FILES.get('file')
        if not uploaded:
            return Response({'detail': 'No file provided.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            text = extract_text(uploaded, uploaded.name)
        except ValueError as e:
            return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({'detail': f'Failed to parse file: {e}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        save = request.query_params.get('save', 'false').lower() in ('1', 'true', 'yes')
        if save:
            project.technical_spec = text
            project.save(update_fields=['technical_spec'])
        return Response({'text': text, 'filename': uploaded.name, 'saved': save})

    @action(detail=True, methods=['post'], url_path='apply-transcript')
    def apply_transcript(self, request, pk=None):
        """Copy an audio file transcript into project.technical_spec."""
        from apps.audio.models import AudioFile
        project = self.get_object()
        audio_file_id = request.data.get('audio_file_id')
        if not audio_file_id:
            return Response({'detail': 'audio_file_id is required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            audio_file = AudioFile.objects.get(id=audio_file_id, project=project)
        except AudioFile.DoesNotExist:
            return Response({'detail': 'Audio file not found.'}, status=status.HTTP_404_NOT_FOUND)
        if not audio_file.transcript:
            return Response({'detail': 'No transcript available for this audio file.'}, status=status.HTTP_400_BAD_REQUEST)
        project.technical_spec = audio_file.transcript
        project.save(update_fields=['technical_spec'])
        return Response(ProjectDetailSerializer(project, context={'request': request}).data)

    @action(detail=True, methods=['post'], url_path='generate-spec',
            parser_classes=[MultiPartParser, FormParser])
    def generate_spec(self, request, pk=None):
        """
        Generate a Technical Specification via Gemini from multiple sources:
          - files       : one or more .docx / .pdf uploads
          - audio_ids   : JSON array string of AudioFile UUIDs
          - extra_text  : free-form additional notes
        Returns { spec: "..." } without saving — frontend shows it for review.
        """
        from apps.audio.models import AudioFile
        from apps.ai_analysis.gemini_service import gemini_service

        project = self.get_object()
        sources: list[str] = []

        # --- uploaded documents ---
        for uploaded in request.FILES.getlist('files'):
            try:
                text = extract_text(uploaded, uploaded.name)
                if text.strip():
                    sources.append(f"[Document: {uploaded.name}]\n{text}")
            except ValueError as e:
                return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)
            except Exception as e:
                return Response(
                    {'detail': f'Failed to parse "{uploaded.name}": {e}'},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

        # --- audio transcripts ---
        raw_ids = request.data.get('audio_ids', '[]')
        try:
            audio_ids = json.loads(raw_ids) if isinstance(raw_ids, str) else raw_ids
        except (json.JSONDecodeError, TypeError):
            audio_ids = []

        for audio_id in audio_ids:
            try:
                af = AudioFile.objects.get(id=audio_id, project=project)
                if af.transcript:
                    label = af.meeting_title or af.original_filename
                    sources.append(f"[Audio transcript: {label}]\n{af.transcript}")
            except AudioFile.DoesNotExist:
                pass

        # --- extra free-form text ---
        extra = request.data.get('extra_text', '').strip()
        if extra:
            sources.append(f"[Additional Notes]\n{extra}")

        if not sources:
            return Response(
                {'detail': 'No source materials provided. Upload files, select audio transcripts, or add notes.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = gemini_service.generate_technical_spec(
            sources=sources,
            project_name=project.name,
            project_description=project.description,
        )

        if result['success']:
            return Response({'spec': result['spec']})
        return Response({'detail': result['error']}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=['get'], url_path='stats')
    def stats(self, request, pk=None):
        project = self.get_object()
        from apps.tasks.models import Epic, Task, SubTask
        epics = Epic.objects.filter(project=project)
        tasks = Task.objects.filter(project=project)
        subtasks = SubTask.objects.filter(task__project=project)

        return Response({
            'epics': {
                'total': epics.count(),
                'by_status': dict(epics.values_list('status').annotate(
                    count=__import__('django.db.models', fromlist=['Count']).Count('id')
                )),
            },
            'tasks': {
                'total': tasks.count(),
                'completed': tasks.filter(status='done').count(),
                'in_progress': tasks.filter(status='in_progress').count(),
                'todo': tasks.filter(status='todo').count(),
            },
            'subtasks': {
                'total': subtasks.count(),
                'completed': subtasks.filter(status='done').count(),
            },
            'total_estimated_hours': float(
                tasks.aggregate(total=__import__('django.db.models', fromlist=['Sum']).Sum('estimated_hours'))['total'] or 0
            ),
            'members_count': project.members.count(),
        })


class SpecDocumentViewSet(viewsets.ModelViewSet):
    """Upload and manage DOCX/PDF documents as TZ source material per project."""
    serializer_class = SpecDocumentSerializer
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    filterset_fields = ['project']
    ordering = ['-created_at']

    def get_queryset(self):
        accessible = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        return SpecDocument.objects.filter(project__in=accessible)

    def perform_create(self, serializer):
        uploaded = self.request.FILES.get('file')
        extracted = ''
        if uploaded:
            try:
                extracted = extract_text(uploaded, uploaded.name)
                uploaded.seek(0)
            except Exception:
                pass
        serializer.save(
            uploaded_by=self.request.user,
            original_filename=uploaded.name if uploaded else '',
            file_size_bytes=uploaded.size if uploaded else None,
            extracted_text=extracted,
        )
