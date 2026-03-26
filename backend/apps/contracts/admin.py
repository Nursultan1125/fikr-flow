from django.contrib import admin
from .models import Contract


@admin.register(Contract)
class ContractAdmin(admin.ModelAdmin):
    list_display = ['project', 'status', 'client_name', 'developer_name', 'version', 'created_at']
    list_filter = ['status']
    search_fields = ['project__name', 'client_name', 'developer_name']
