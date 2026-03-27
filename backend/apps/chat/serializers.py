from rest_framework import serializers
from .models import ChatMessage


class ChatMessageSerializer(serializers.ModelSerializer):
    user_name = serializers.SerializerMethodField()

    class Meta:
        model = ChatMessage
        fields = ['id', 'project', 'role', 'content', 'user_name', 'tokens_used', 'created_at']
        read_only_fields = ['id', 'role', 'tokens_used', 'created_at', 'user_name']

    def get_user_name(self, obj):
        if obj.user:
            return obj.user.get_full_name() or obj.user.email
        return 'Unknown'
