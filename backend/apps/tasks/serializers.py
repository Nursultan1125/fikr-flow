from rest_framework import serializers
from apps.users.serializers import UserSerializer
from .models import Epic, Task, SubTask, TaskComment


class SubTaskSerializer(serializers.ModelSerializer):
    assigned_to = UserSerializer(read_only=True)
    assigned_to_id = serializers.PrimaryKeyRelatedField(
        source='assigned_to',
        queryset=__import__('apps.users.models', fromlist=['User']).User.objects.all(),
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = SubTask
        fields = ['id', 'title', 'description', 'status', 'assigned_to', 'assigned_to_id',
                  'estimated_hours', 'order', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class TaskCommentSerializer(serializers.ModelSerializer):
    author = UserSerializer(read_only=True)

    class Meta:
        model = TaskComment
        fields = ['id', 'author', 'content', 'created_at', 'updated_at']
        read_only_fields = ['id', 'author', 'created_at', 'updated_at']


class TaskListSerializer(serializers.ModelSerializer):
    assigned_to = UserSerializer(read_only=True)
    subtasks_count = serializers.SerializerMethodField()
    completed_subtasks_count = serializers.SerializerMethodField()

    class Meta:
        model = Task
        fields = [
            'id', 'project', 'epic', 'title', 'task_type', 'status', 'priority',
            'assigned_to', 'complexity_score', 'estimated_hours', 'actual_hours',
            'story_points', 'required_stack', 'required_role',
            'start_date', 'due_date', 'order', 'tags',
            'included_in_estimate', 'description_status',
            'subtasks_count', 'completed_subtasks_count',
            'created_at', 'updated_at',
        ]

    def get_subtasks_count(self, obj):
        return obj.subtasks.count()

    def get_completed_subtasks_count(self, obj):
        return obj.subtasks.filter(status='done').count()


class TaskDetailSerializer(TaskListSerializer):
    subtasks = SubTaskSerializer(many=True, read_only=True)
    comments = TaskCommentSerializer(many=True, read_only=True)
    assigned_to_id = serializers.PrimaryKeyRelatedField(
        source='assigned_to',
        queryset=__import__('apps.users.models', fromlist=['User']).User.objects.all(),
        write_only=True, required=False, allow_null=True
    )

    class Meta(TaskListSerializer.Meta):
        fields = TaskListSerializer.Meta.fields + [
            'subtasks', 'comments', 'assigned_to_id', 'description', 'technical_description',
        ]


class TaskCreateUpdateSerializer(serializers.ModelSerializer):
    assigned_to_id = serializers.PrimaryKeyRelatedField(
        source='assigned_to',
        queryset=__import__('apps.users.models', fromlist=['User']).User.objects.all(),
        required=False, allow_null=True
    )

    class Meta:
        model = Task
        fields = [
            'project', 'epic', 'title', 'description', 'task_type', 'status', 'priority',
            'assigned_to_id', 'complexity_score', 'estimated_hours', 'actual_hours',
            'story_points', 'required_stack', 'required_role',
            'start_date', 'due_date', 'order', 'tags', 'included_in_estimate',
        ]


class EpicSerializer(serializers.ModelSerializer):
    tasks = TaskListSerializer(many=True, read_only=True)
    tasks_count = serializers.ReadOnlyField()
    completed_tasks_count = serializers.ReadOnlyField()

    class Meta:
        model = Epic
        fields = [
            'id', 'project', 'title', 'description', 'status',
            'complexity_score', 'estimated_hours', 'start_date', 'end_date',
            'order', 'color', 'tasks', 'tasks_count', 'completed_tasks_count',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class EpicListSerializer(serializers.ModelSerializer):
    tasks_count = serializers.ReadOnlyField()
    completed_tasks_count = serializers.ReadOnlyField()

    class Meta:
        model = Epic
        fields = [
            'id', 'project', 'title', 'description', 'status',
            'complexity_score', 'estimated_hours', 'start_date', 'end_date',
            'order', 'color', 'tasks_count', 'completed_tasks_count',
            'created_at', 'updated_at',
        ]
