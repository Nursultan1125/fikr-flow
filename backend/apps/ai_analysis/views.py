from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import ProjectAnalysis
from .serializers import ProjectAnalysisSerializer
from .tasks import analyze_project_task


class ProjectAnalysisViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ProjectAnalysisSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible_projects = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        return ProjectAnalysis.objects.filter(project__in=accessible_projects)

    @action(detail=False, methods=['post'], url_path='run')
    def run_analysis(self, request):
        project_id = request.data.get('project_id')
        if not project_id:
            return Response({'detail': 'project_id required'}, status=status.HTTP_400_BAD_REQUEST)

        from apps.projects.models import Project
        try:
            project = Project.objects.get(id=project_id)
        except Project.DoesNotExist:
            return Response({'detail': 'Project not found'}, status=status.HTTP_404_NOT_FOUND)

        if not project.technical_spec and not project.description:
            return Response(
                {'detail': 'Project needs a technical specification or description for analysis.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        analysis = ProjectAnalysis.objects.create(project=project)
        analyze_project_task.delay(str(project_id), str(analysis.id))

        return Response(
            ProjectAnalysisSerializer(analysis).data,
            status=status.HTTP_202_ACCEPTED
        )

    @action(detail=True, methods=['get'], url_path='status')
    def check_status(self, request, pk=None):
        analysis = self.get_object()
        return Response({
            'id': str(analysis.id),
            'status': analysis.status,
            'updated_at': analysis.updated_at,
        })
