from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from .models import Epic, Task, SubTask, TaskComment
from .serializers import (
    EpicSerializer, EpicListSerializer,
    TaskListSerializer, TaskDetailSerializer, TaskCreateUpdateSerializer,
    SubTaskSerializer, TaskCommentSerializer
)


class EpicViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['project', 'status']
    search_fields = ['title', 'description']
    ordering_fields = ['order', 'created_at', 'start_date']

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible_projects = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        return Epic.objects.filter(project__in=accessible_projects).prefetch_related('tasks')

    def get_serializer_class(self):
        if self.action == 'list':
            return EpicListSerializer
        return EpicSerializer

    @action(detail=True, methods=['post'], url_path='reorder')
    def reorder(self, request, pk=None):
        epic = self.get_object()
        new_order = request.data.get('order')
        if new_order is not None:
            epic.order = new_order
            epic.save(update_fields=['order'])
        return Response(EpicListSerializer(epic).data)


class TaskViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['project', 'epic', 'status', 'priority', 'task_type', 'assigned_to']
    search_fields = ['title', 'description']
    ordering_fields = ['order', 'created_at', 'due_date', 'priority', 'complexity_score']

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible_projects = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        return Task.objects.filter(
            project__in=accessible_projects
        ).select_related('assigned_to', 'epic', 'project').prefetch_related('subtasks', 'comments')

    def get_serializer_class(self):
        if self.action == 'list':
            return TaskListSerializer
        if self.action in ['create', 'update', 'partial_update']:
            return TaskCreateUpdateSerializer
        return TaskDetailSerializer

    @action(detail=True, methods=['post'], url_path='move')
    def move(self, request, pk=None):
        task = self.get_object()
        new_status = request.data.get('status')
        new_epic = request.data.get('epic_id')
        if new_status:
            task.status = new_status
        if new_epic is not None:
            task.epic_id = new_epic or None
        task.save()
        return Response(TaskListSerializer(task).data)

    @action(detail=True, methods=['get', 'post'], url_path='comments')
    def comments(self, request, pk=None):
        task = self.get_object()
        if request.method == 'GET':
            return Response(TaskCommentSerializer(task.comments.all(), many=True).data)
        serializer = TaskCommentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        comment = serializer.save(task=task, author=request.user)
        return Response(TaskCommentSerializer(comment).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get', 'post'], url_path='subtasks')
    def subtasks(self, request, pk=None):
        task = self.get_object()
        if request.method == 'GET':
            return Response(SubTaskSerializer(task.subtasks.all(), many=True).data)
        serializer = SubTaskSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        subtask = serializer.save(task=task)
        return Response(SubTaskSerializer(subtask).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'], url_path='board')
    def board(self, request):
        project_id = request.query_params.get('project')
        if not project_id:
            return Response({'detail': 'project parameter required'}, status=status.HTTP_400_BAD_REQUEST)
        tasks = self.get_queryset().filter(project_id=project_id)
        board_data = {}
        for status_choice in Task.Status.choices:
            status_key = status_choice[0]
            board_data[status_key] = TaskListSerializer(
                tasks.filter(status=status_key), many=True
            ).data
        return Response(board_data)


class SubTaskViewSet(viewsets.ModelViewSet):
    serializer_class = SubTaskSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible_projects = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        return SubTask.objects.filter(task__project__in=accessible_projects)
