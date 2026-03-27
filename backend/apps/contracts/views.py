from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from django.utils import timezone
from .models import Contract
from .serializers import ContractSerializer, ContractCreateSerializer
from apps.ai_analysis.tasks import generate_contract_task


class ContractViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['project', 'status']
    ordering_fields = ['created_at']
    ordering = ['-created_at']

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible_projects = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user)
        )
        return Contract.objects.filter(project__in=accessible_projects)

    def get_serializer_class(self):
        if self.action == 'create':
            return ContractCreateSerializer
        return ContractSerializer

    def perform_create(self, serializer):
        contract = serializer.save(created_by=self.request.user)
        generate_contract_task.delay(str(contract.id))

    @action(detail=True, methods=['post'], url_path='regenerate')
    def regenerate(self, request, pk=None):
        contract = self.get_object()
        contract.status = 'draft'
        contract.content = ''
        contract.version += 1
        contract.save()
        generate_contract_task.delay(str(contract.id))
        return Response({'detail': 'Contract regeneration started.'})

    @action(detail=True, methods=['post'], url_path='sign/client')
    def sign_client(self, request, pk=None):
        contract = self.get_object()
        contract.client_signed_at = timezone.now()
        if contract.developer_signed_at:
            contract.status = Contract.ContractStatus.SIGNED
        else:
            contract.status = Contract.ContractStatus.PENDING_REVIEW
        contract.save()
        return Response(ContractSerializer(contract).data)

    @action(detail=True, methods=['post'], url_path='sign/developer')
    def sign_developer(self, request, pk=None):
        contract = self.get_object()
        contract.developer_signed_at = timezone.now()
        if contract.client_signed_at:
            contract.status = Contract.ContractStatus.SIGNED
        else:
            contract.status = Contract.ContractStatus.PENDING_REVIEW
        contract.save()
        return Response(ContractSerializer(contract).data)

    @action(detail=True, methods=['patch'], url_path='edit')
    def edit_content(self, request, pk=None):
        contract = self.get_object()
        content = request.data.get('content')
        if content:
            contract.content = content
            contract.save(update_fields=['content', 'updated_at'])
        return Response(ContractSerializer(contract).data)
