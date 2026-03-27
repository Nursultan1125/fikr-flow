import logging
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import ChatMessage
from .serializers import ChatMessageSerializer

logger = logging.getLogger(__name__)


class ProjectChatViewSet(viewsets.ViewSet):
    permission_classes = [permissions.IsAuthenticated]

    def _get_project(self, project_id):
        from apps.projects.models import Project
        from django.db.models import Q
        return Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user),
            id=project_id
        ).first()

    def list(self, request, project_pk=None):
        """Return chat history for a project."""
        project = self._get_project(project_pk)
        if not project:
            return Response({'detail': 'Project not found.'}, status=status.HTTP_404_NOT_FOUND)
        messages = ChatMessage.objects.filter(project=project).order_by('created_at')
        serializer = ChatMessageSerializer(messages, many=True)
        return Response(serializer.data)

    def create(self, request, project_pk=None):
        """
        Send a message and get AI response.

        Uses LangChain conversation chain:
        - ConversationBufferWindowMemory (last K=10 turns, not full history)
        - Optimised context (LangChain summaries ~5k chars, not 100k+ raw text)
        - Token savings vs old approach: up to 95% on large projects
        """
        project = self._get_project(project_pk)
        if not project:
            return Response({'detail': 'Project not found.'}, status=status.HTTP_404_NOT_FOUND)

        user_message = request.data.get('message', '').strip()
        if not user_message:
            return Response({'detail': 'Message is required.'}, status=status.HTTP_400_BAD_REQUEST)

        user_msg = ChatMessage.objects.create(
            project=project, user=request.user,
            role=ChatMessage.Role.USER, content=user_message
        )

        try:
            lang = getattr(project, 'preferred_language', 'ru') or 'ru'

            # Build DB history string to seed LangChain memory on first call
            history_qs = (
                ChatMessage.objects
                .filter(project=project)
                .exclude(id=user_msg.id)
                .order_by('-created_at')[:20]
            )
            history_text = '\n'.join(
                f"{'USER' if m.role == ChatMessage.Role.USER else 'ASSISTANT'}: {m.content}"
                for m in reversed(list(history_qs))
            )

            # Invalidate stale in-memory context so full context is rebuilt
            # each request (project data may have changed since last message)
            from apps.ai_analysis.langchain_service import (
                chat_with_project, clear_chat_memory
            )
            clear_chat_memory(str(project.id))

            ai_content = chat_with_project(
                project=project,
                user_message=user_message,
                db_history=history_text,
                language=lang,
            )

            ai_msg = ChatMessage.objects.create(
                project=project, user=request.user,
                role=ChatMessage.Role.ASSISTANT, content=ai_content
            )
            return Response({
                'user_message': ChatMessageSerializer(user_msg).data,
                'assistant_message': ChatMessageSerializer(ai_msg).data,
            }, status=status.HTTP_201_CREATED)

        except Exception as e:
            logger.error(f"Chat (LangChain) error: {e}", exc_info=True)

            # Fallback to direct Gemini if LangChain fails
            try:
                from apps.ai_analysis.gemini_service import gemini_service
                from apps.ai_analysis.context_builder import build_project_context
                context = build_project_context(project, language=lang)
                result = gemini_service.chat_about_project(
                    project=project,
                    project_context=context,
                    user_message=user_message,
                    chat_history=history_text,
                    language=lang,
                )
                ai_content = result.get('response', 'Извините, не удалось получить ответ.')
            except Exception as e2:
                logger.error(f"Fallback chat error: {e2}")
                ai_content = 'Произошла ошибка при обработке запроса. Попробуйте ещё раз.'

            ai_msg = ChatMessage.objects.create(
                project=project, user=request.user,
                role=ChatMessage.Role.ASSISTANT, content=ai_content
            )
            return Response({
                'user_message': ChatMessageSerializer(user_msg).data,
                'assistant_message': ChatMessageSerializer(ai_msg).data,
            }, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['delete'], url_path='clear')
    def clear_history(self, request, project_pk=None):
        project = self._get_project(project_pk)
        if not project:
            return Response({'detail': 'Not found.'}, status=status.HTTP_404_NOT_FOUND)
        ChatMessage.objects.filter(project=project).delete()

        # Also clear LangChain in-memory conversation
        try:
            from apps.ai_analysis.langchain_service import clear_chat_memory
            clear_chat_memory(str(project.id))
        except Exception:
            pass

        return Response({'detail': 'Chat history cleared.'})
