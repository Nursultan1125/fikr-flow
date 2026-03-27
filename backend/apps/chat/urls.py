from django.urls import path
from .views import ProjectChatViewSet

chat_list = ProjectChatViewSet.as_view({'get': 'list', 'post': 'create'})
chat_clear = ProjectChatViewSet.as_view({'delete': 'clear_history'})

urlpatterns = [
    path('', chat_list, name='chat-list'),
    path('clear/', chat_clear, name='chat-clear'),
]
