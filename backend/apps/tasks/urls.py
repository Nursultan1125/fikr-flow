from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import EpicViewSet, TaskViewSet, SubTaskViewSet

router = DefaultRouter()
router.register('epics', EpicViewSet, basename='epics')
router.register('subtasks', SubTaskViewSet, basename='subtasks')
router.register('', TaskViewSet, basename='tasks')

urlpatterns = [
    path('', include(router.urls)),
]
