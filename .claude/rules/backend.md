---
paths:
  - "backend/**/*.py"
  - "manage.py"
---

# Django Backend Conventions

## Models

- UUID primary key on every new model: `id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)`.
- Add `created_at = models.DateTimeField(auto_now_add=True)` and `updated_at = models.DateTimeField(auto_now=True)`.
- Use `TextChoices` inner classes for all enums — never bare string literals.
- Persist AI-generated content (summaries, analysis JSON) in DB fields so it is never recomputed.
- After any field change: `python manage.py makemigrations <app>` (from repo root). Migration name
  pattern: `0002_<model>_<field>.py`.

## ViewSets — access control is mandatory

Always scope the queryset to projects the requesting user can see:

```python
def get_queryset(self):
    from django.db.models import Q
    accessible = Project.objects.filter(
        Q(owner=self.request.user) | Q(members__user=self.request.user)
    )
    return MyModel.objects.filter(project__in=accessible)
```

- `get_serializer_class()`: lightweight serializer for `list`, full serializer for `retrieve`.
- Custom actions: `@action(detail=True/False, methods=[...], url_path='kebab-case')`.
- Default permission is `IsAuthenticated` (set globally); public share endpoints must opt out explicitly.

## Serializers

List serializers expose minimal fields (fast queries); detail serializers subclass them and add nested
data. Don't bloat list endpoints with nested relations.

## Celery tasks — where all AI lives

```python
@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def analyze_project_task(self, project_id: str, analysis_id: str):
    analysis = ProjectAnalysis.objects.get(id=analysis_id)
    analysis.status = 'processing'; analysis.save()
    try:
        ...                                  # AI work here, never in a view
        analysis.status = 'completed'; analysis.save()
    except Exception as exc:
        analysis.status = 'failed'; analysis.save()
        raise self.retry(exc=exc)
```

Always set status `processing` at the start and `completed`/`failed` at the end so frontend polling can
resolve. The Celery worker must be running (`celery -A config worker -l info`) or tasks never execute.

## URLs & settings

- API prefix `api/v1/`. Each app has a `urls.py` with a `DefaultRouter`, included from `backend/config/urls.py`.
- New app → add `'apps.<name>'` to `LOCAL_APPS` in `backend/config/settings/base.py` AND a
  `path('api/v1/<name>/', include('apps.<name>.urls'))` in `config/urls.py`.
- Secrets via `env()`; `.env` is read from the **repo root**, not `backend/`.

See `docs/constitution/architecture/data-models.md` for the full model field reference.
