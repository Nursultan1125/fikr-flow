"""
Catch-all view that serves the React SPA index.html for any
route not matched by the API or admin URLs.

In development (DEBUG=True) it shows a helpful page if the
React app hasn't been built yet instead of a confusing 404.
"""
from pathlib import Path
from django.http import HttpResponse, Http404
from django.conf import settings


def serve_react(request, *args, **kwargs):
    index_path: Path = settings.FRONTEND_BUILD_DIR / 'index.html'

    if not index_path.exists():
        if settings.DEBUG:
            return HttpResponse(
                """
                <html>
                <head><title>TaskParser — build React first</title></head>
                <body style="font-family:monospace;padding:2rem;background:#0f172a;color:#94a3b8">
                  <h2 style="color:#6366f1">⚡ TaskParser API is running</h2>
                  <p>The React frontend has not been built yet.</p>
                  <p>Run one of the following:</p>
                  <pre style="background:#1e293b;padding:1rem;border-radius:8px;color:#e2e8f0">
# dev mode (hot-reload, recommended during development)
cd frontend && npm run dev
# → open http://localhost:5173

# OR build once and serve through Django on :8000
cd frontend && npm run build
# → open http://localhost:8000
                  </pre>
                  <hr style="border-color:#334155;margin:2rem 0">
                  <p>API:&nbsp; <a href="/api/v1/" style="color:#818cf8">/api/v1/</a></p>
                  <p>Docs:&nbsp;<a href="/api/docs/" style="color:#818cf8">/api/docs/</a></p>
                  <p>Admin:<a href="/admin/" style="color:#818cf8">/admin/</a></p>
                </body>
                </html>
                """,
                status=200,
                content_type='text/html',
            )
        raise Http404("Frontend not built. Run `npm run build` in the frontend directory.")

    return HttpResponse(
        index_path.read_bytes(),
        content_type='text/html; charset=utf-8',
    )
