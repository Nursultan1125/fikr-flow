from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db.models import Q
from django.utils import timezone
from .models import Project, ProjectMember, ProjectInvitation
from .serializers import (
    ProjectListSerializer, ProjectDetailSerializer,
    ProjectCreateUpdateSerializer, ProjectMemberSerializer, ProjectInvitationSerializer
)
from .permissions import IsProjectMember, IsProjectOwnerOrPM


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
