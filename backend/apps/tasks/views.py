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

    @action(detail=True, methods=['post'], url_path='toggle-estimate')
    def toggle_estimate(self, request, pk=None):
        """Include or exclude task from project estimation."""
        task = self.get_object()
        task.included_in_estimate = not task.included_in_estimate
        task.save(update_fields=['included_in_estimate'])
        return Response({'id': str(task.id), 'included_in_estimate': task.included_in_estimate})

    @action(detail=True, methods=['post'], url_path='generate-description')
    def generate_description(self, request, pk=None):
        """
        Trigger async generation of a detailed multi-step technical description for the task.
        The Celery worker runs 3 LLM calls sequentially (business analysis → technical design
        → implementation plan) and saves the result to task.technical_description.
        Poll task.description_status: processing → completed|failed.
        """
        task = self.get_object()
        if task.description_status == 'processing':
            return Response(
                {'detail': 'Описание уже генерируется', 'status': 'processing'},
                status=status.HTTP_200_OK,
            )
        from apps.ai_analysis.tasks import generate_task_description_task
        generate_task_description_task.delay(str(task.id))
        task.description_status = 'processing'
        task.save(update_fields=['description_status'])
        return Response({'status': 'processing', 'task_id': str(task.id)}, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['post'], url_path='split-to-subtasks')
    def split_to_subtasks(self, request, pk=None):
        """
        Split a task into subtasks using LangChain (fallback: raw Gemini).
        LangChain is cheaper because it uses structured prompts with less overhead.
        """
        task = self.get_object()
        try:
            lang = getattr(task.project, 'preferred_language', 'ru') or 'ru'
            count = int(request.data.get('count', 5))
            count = max(2, min(count, 20))
            try:
                from apps.ai_analysis.langchain_service import split_task_with_langchain
                result = split_task_with_langchain(
                    task_title=task.title,
                    task_description=task.description,
                    estimated_hours=float(task.estimated_hours or 0),
                    language=lang,
                    count=count,
                )
            except ImportError:
                from apps.ai_analysis.gemini_service import gemini_service
                result = gemini_service.split_task_to_subtasks(
                    task_title=task.title,
                    task_description=task.description,
                    estimated_hours=task.estimated_hours,
                    language=lang,
                )
            if not result['success']:
                return Response({'detail': result.get('error', 'AI error')}, status=status.HTTP_400_BAD_REQUEST)
            created = []
            for i, sub in enumerate(result.get('subtasks', [])):
                from .models import SubTask
                st = SubTask.objects.create(
                    task=task,
                    title=sub['title'],
                    description=sub.get('description', ''),
                    estimated_hours=sub.get('estimated_hours', 0),
                    order=i,
                )
                created.append(SubTaskSerializer(st).data)
            return Response({'subtasks': created}, status=status.HTTP_201_CREATED)
        except Exception as e:
            return Response({'detail': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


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
