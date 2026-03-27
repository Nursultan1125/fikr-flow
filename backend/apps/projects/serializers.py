from rest_framework import serializers
from apps.users.serializers import UserSerializer
from .models import Project, ProjectMember, ProjectInvitation, SpecDocument


class ProjectMemberSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    user_id = serializers.PrimaryKeyRelatedField(
        source='user', queryset=__import__('apps.users.models', fromlist=['User']).User.objects.all(),
        write_only=True
    )

    class Meta:
        model = ProjectMember
        fields = ['id', 'user', 'user_id', 'role', 'joined_at', 'invited_by']
        read_only_fields = ['id', 'joined_at', 'invited_by']


class ProjectListSerializer(serializers.ModelSerializer):
    owner = UserSerializer(read_only=True)
    members_count = serializers.ReadOnlyField()
    my_role = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = [
            'id', 'name', 'description', 'status', 'priority',
            'owner', 'members_count', 'my_role',
            'is_partially_implemented', 'completion_percentage',
            'tech_stack', 'budget_min', 'budget_max', 'currency',
            'start_date', 'end_date', 'is_public',
            'preferred_language', 'developer_rate', 'hourly_rates_by_role',
            'created_at', 'updated_at',
        ]

    def get_my_role(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            member = obj.members.filter(user=request.user).first()
            if member:
                return member.role
            if obj.owner == request.user:
                return 'owner'
        return None


class ProjectDetailSerializer(ProjectListSerializer):
    members = ProjectMemberSerializer(many=True, read_only=True)

    class Meta(ProjectListSerializer.Meta):
        fields = ProjectListSerializer.Meta.fields + [
            'technical_spec', 'existing_implementation_notes',
            'share_token', 'members',
        ]

    # preferred_language, developer_rate, hourly_rates_by_role already in parent


class ProjectCreateUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Project
        fields = [
            'name', 'description', 'status', 'priority',
            'technical_spec', 'tech_stack',
            'is_partially_implemented', 'existing_implementation_notes',
            'completion_percentage', 'is_public',
            'budget_min', 'budget_max', 'currency',
            'start_date', 'end_date',
            'preferred_language', 'developer_rate', 'hourly_rates_by_role',
        ]

    def create(self, validated_data):
        user = self.context['request'].user
        project = Project.objects.create(owner=user, **validated_data)
        ProjectMember.objects.create(project=project, user=user, role=ProjectMember.MemberRole.OWNER)
        return project


class ProjectInvitationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectInvitation
        fields = ['id', 'email', 'role', 'status', 'created_at', 'expires_at']
        read_only_fields = ['id', 'status', 'created_at']


class SpecDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = SpecDocument
        fields = [
            'id', 'project', 'file', 'original_filename',
            'file_size_bytes', 'extracted_text', 'uploaded_by', 'created_at',
        ]
        read_only_fields = ['id', 'original_filename', 'file_size_bytes', 'extracted_text', 'uploaded_by', 'created_at']
