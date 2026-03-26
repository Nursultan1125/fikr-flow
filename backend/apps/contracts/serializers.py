from rest_framework import serializers
from .models import Contract


class ContractSerializer(serializers.ModelSerializer):
    class Meta:
        model = Contract
        fields = [
            'id', 'project', 'status',
            'client_name', 'client_email', 'client_company',
            'developer_name', 'developer_email', 'developer_company',
            'content', 'version',
            'client_signed_at', 'developer_signed_at',
            'created_by', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'version', 'created_by', 'created_at', 'updated_at']


class ContractCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Contract
        fields = [
            'project',
            'client_name', 'client_email', 'client_company',
            'developer_name', 'developer_email', 'developer_company',
        ]
