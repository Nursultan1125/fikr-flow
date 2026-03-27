from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import ProjectViewSet, SpecDocumentViewSet

router = DefaultRouter()
router.register('', ProjectViewSet, basename='projects')

docs_router = DefaultRouter()
docs_router.register('documents', SpecDocumentViewSet, basename='spec-documents')

urlpatterns = [
    path('', include(router.urls)),
    path('', include(docs_router.urls)),
]
