from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import ProjectAnalysisViewSet

router = DefaultRouter()
router.register('', ProjectAnalysisViewSet, basename='analysis')

urlpatterns = [
    path('', include(router.urls)),
]
