from django.contrib import admin
from .models import Project, ProjectMember, ProjectInvitation


class ProjectMemberInline(admin.TabularInline):
    model = ProjectMember
    extra = 0


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ['name', 'owner', 'status', 'priority', 'is_partially_implemented', 'created_at']
    list_filter = ['status', 'priority', 'is_partially_implemented', 'is_public']
    search_fields = ['name', 'description']
    inlines = [ProjectMemberInline]


@admin.register(ProjectMember)
class ProjectMemberAdmin(admin.ModelAdmin):
    list_display = ['user', 'project', 'role', 'joined_at']
    list_filter = ['role']


@admin.register(ProjectInvitation)
class ProjectInvitationAdmin(admin.ModelAdmin):
    list_display = ['email', 'project', 'role', 'status', 'created_at']
    list_filter = ['status', 'role']
