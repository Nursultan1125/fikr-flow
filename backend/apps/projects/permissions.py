from rest_framework import permissions
from .models import ProjectMember


class IsProjectMember(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            if obj.is_public:
                return True
        return (
            obj.owner == request.user or
            obj.members.filter(user=request.user).exists()
        )


class IsProjectOwnerOrPM(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return IsProjectMember().has_object_permission(request, view, obj)
        return (
            obj.owner == request.user or
            obj.members.filter(
                user=request.user,
                role__in=[ProjectMember.MemberRole.OWNER, ProjectMember.MemberRole.PROJECT_MANAGER]
            ).exists()
        )
