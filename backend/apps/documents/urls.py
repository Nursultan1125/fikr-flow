from rest_framework.routers import DefaultRouter
from .views import ProjectDocumentViewSet

router = DefaultRouter()
router.register(r'', ProjectDocumentViewSet, basename='documents')

urlpatterns = router.urls
