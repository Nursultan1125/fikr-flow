from rest_framework import serializers
from .models import ProjectAnalysis


class ProjectAnalysisSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectAnalysis
        fields = [
            'id', 'project', 'status',
            'overall_complexity', 'complexity_explanation', 'complexity_breakdown',
            'total_hours_min', 'total_hours_max', 'hours_breakdown',
            'recommended_team_size_min', 'recommended_team_size_max',
            'team_composition', 'recommended_stack',
            'price_min', 'price_max', 'price_currency', 'price_breakdown',
            'timeline_days_min', 'timeline_days_max', 'timeline_breakdown',
            'suggested_milestones', 'risks', 'recommendations',
            'ai_model_used', 'created_at', 'updated_at', 'error_message',
        ]
        read_only_fields = ['id', 'status', 'created_at', 'updated_at', 'error_message']
