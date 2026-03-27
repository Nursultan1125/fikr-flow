from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.conf.urls.static import static
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView, SpectacularRedocView
from config.frontend_view import serve_react

urlpatterns = [
    path('admin/', admin.site.urls),

    # ── API v1 ────────────────────────────────────────────────────────────
    path('api/v1/auth/',      include('apps.users.urls')),
    path('api/v1/projects/',  include('apps.projects.urls')),
    path('api/v1/tasks/',     include('apps.tasks.urls')),
    path('api/v1/analysis/',  include('apps.ai_analysis.urls')),
    path('api/v1/contracts/', include('apps.contracts.urls')),
    path('api/v1/audio/',     include('apps.audio.urls')),
    path('api/v1/documents/', include('apps.documents.urls')),
    path('api/v1/projects/<str:project_pk>/chat/', include('apps.chat.urls')),

    # Djoser (social auth + jwt endpoints)
    path('api/v1/djoser/', include('djoser.urls')),
    path('api/v1/djoser/', include('djoser.urls.jwt')),

    # ── API Docs (Swagger / ReDoc) ────────────────────────────────────────
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/',   SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/redoc/',  SpectacularRedocView.as_view(url_name='schema'),   name='redoc'),
]

# ── Media files in development ─────────────────────────────────────────────
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# ── React SPA catch-all ────────────────────────────────────────────────────
# Must be LAST — matches every path not handled above.
# In dev: shows a helper page if `npm run build` hasn't been run yet.
# In prod: serves the built index.html for client-side routing.
urlpatterns += [
    re_path(r'^.*$', serve_react, name='react-app'),
]
