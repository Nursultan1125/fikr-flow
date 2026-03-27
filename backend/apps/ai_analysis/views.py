from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import ProjectAnalysis
from .serializers import ProjectAnalysisSerializer
from .tasks import analyze_project_task, generate_tz_task


class ProjectAnalysisViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ProjectAnalysisSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible_projects = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        qs = ProjectAnalysis.objects.filter(project__in=accessible_projects)
        project_id = self.request.query_params.get('project')
        if project_id:
            qs = qs.filter(project_id=project_id)
        return qs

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

        # Allow analysis if project has any content source
        has_content = (
            project.technical_spec or project.description
            or project.spec_documents.exists()
            or project.documents.filter(processing_status='completed').exists()
            or project.audio_files.filter(processing_status__in=['transcribed', 'completed']).exists()
        )
        if not has_content:
            return Response(
                {'detail': 'Add a description, documents, or audio recordings before running analysis.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        analysis = ProjectAnalysis.objects.create(project=project)
        analyze_project_task.delay(str(project_id), str(analysis.id))

        return Response(ProjectAnalysisSerializer(analysis).data, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['get'], url_path='status')
    def check_status(self, request, pk=None):
        analysis = self.get_object()
        return Response({
            'id': str(analysis.id),
            'status': analysis.status,
            'updated_at': analysis.updated_at,
        })

    @action(detail=False, methods=['post'], url_path='generate-tz')
    def generate_tz(self, request):
        """Generate a professional TZ document for a project."""
        project_id = request.data.get('project_id')
        if not project_id:
            return Response({'detail': 'project_id required'}, status=status.HTTP_400_BAD_REQUEST)

        from apps.projects.models import Project
        try:
            project = Project.objects.get(id=project_id)
        except Project.DoesNotExist:
            return Response({'detail': 'Project not found'}, status=status.HTTP_404_NOT_FOUND)

        # Run synchronously for simplicity (TZ generation is fast enough)
        from .gemini_service import gemini_service
        from .context_builder import build_project_context
        full_context = build_project_context(project)
        result = gemini_service.generate_professional_tz(project, full_context=full_context)

        if result['success']:
            project.technical_spec = result['content']
            project.save(update_fields=['technical_spec'])
            return Response({'detail': 'TZ generated', 'content': result['content']})
        else:
            return Response({'detail': result.get('error', 'Generation failed')},
                            status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=False, methods=['get'], url_path='cost-summary')
    def cost_summary(self, request):
        """Return cost summary for a project using current developer rate."""
        project_id = request.query_params.get('project')
        if not project_id:
            return Response({'detail': 'project required'}, status=status.HTTP_400_BAD_REQUEST)

        from apps.projects.models import Project
        from apps.tasks.models import Task
        from django.db.models import Q, Sum

        try:
            project = Project.objects.get(id=project_id)
        except Project.DoesNotExist:
            return Response({'detail': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        rate = float(getattr(project, 'developer_rate', 0) or 0)
        tasks = Task.objects.filter(project=project, included_in_estimate=True)
        excluded_tasks = Task.objects.filter(project=project, included_in_estimate=False)

        total_hours = sum(t.estimated_hours for t in tasks)
        total_cost = total_hours * rate

        by_type = {}
        for task in tasks:
            by_type.setdefault(task.task_type, {'hours': 0, 'count': 0})
            by_type[task.task_type]['hours'] += task.estimated_hours
            by_type[task.task_type]['count'] += 1

        return Response({
            'project_id': project_id,
            'developer_rate': rate,
            'currency': project.currency,
            'included_tasks_count': tasks.count(),
            'excluded_tasks_count': excluded_tasks.count(),
            'total_estimated_hours': round(total_hours, 1),
            'total_estimated_cost': round(total_cost, 2),
            'breakdown_by_type': by_type,
        })
