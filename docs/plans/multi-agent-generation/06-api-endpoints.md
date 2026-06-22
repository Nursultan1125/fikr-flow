# 06 — API-эндпоинты

**Цель:** дать фронту запуск джоба, поллинг прогресса, отмену и чтение дерева.
**Зависит от:** `02` (модели), `04` (таски). **Нужен для:** `07`.
**Файлы:** `backend/apps/ai_analysis/{views,serializers,urls}.py`, `backend/apps/tasks/serializers.py`.

## 6.1 Сериализаторы (`ai_analysis/serializers.py`)

```python
class TaskGenerationJobSerializer(serializers.ModelSerializer):
    progress_percent = serializers.IntegerField(read_only=True)   # из @property
    class Meta:
        model = TaskGenerationJob
        fields = ['id', 'project', 'status', 'depth', 'current_phase',
                  'total_nodes', 'completed_nodes', 'failed_nodes', 'progress_percent',
                  'error_message', 'created_at', 'updated_at']

class TaskGenerationJobDetailSerializer(TaskGenerationJobSerializer):
    class Meta(TaskGenerationJobSerializer.Meta):
        fields = TaskGenerationJobSerializer.Meta.fields + [
            'plan', 'critical_points', 'orchestrator_model', 'worker_model',
            'orchestrator_tier', 'worker_tier']
```

## 6.2 ViewSet (`ai_analysis/views.py`)

```python
class TaskGenerationJobViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = TaskGenerationJobSerializer

    def get_queryset(self):
        from apps.projects.models import Project
        from django.db.models import Q
        accessible = Project.objects.filter(
            Q(owner=self.request.user) | Q(members__user=self.request.user))
        qs = TaskGenerationJob.objects.filter(project__in=accessible)
        pid = self.request.query_params.get('project')
        return qs.filter(project_id=pid) if pid else qs

    @action(detail=False, methods=['post'], url_path='run')
    def run(self, request):
        # 1. project_id (обяз.), depth (default 3, clamp 3..10),
        #    orchestrator_tier/worker_tier (опц., валидировать против settings.AI_MODEL_TIERS ключей)
        # 2. проверить доступ к проекту (через get_queryset-скоуп проектов)
        # 3. гард has_content (переиспользовать из run_analysis: technical_spec / description /
        #    spec_documents / documents(completed) / audio_files(transcribed|completed))
        # 4. analysis = ProjectAnalysis.objects.create(project=..., status='pending')
        #    job = TaskGenerationJob.objects.create(project=..., analysis=analysis, depth=..., status='queued',
        #                                           orchestrator_tier=..., worker_tier=...)
        #    run_generation_job.delay(str(job.id))
        # 5. return Response(TaskGenerationJobSerializer(job).data, status=202)
        ...

    @action(detail=True, methods=['get'], url_path='status')
    def job_status(self, request, pk=None):
        job = self.get_object()
        return Response({
            'id': str(job.id), 'status': job.status, 'current_phase': job.current_phase,
            'total_nodes': job.total_nodes, 'completed_nodes': job.completed_nodes,
            'failed_nodes': job.failed_nodes, 'progress_percent': job.progress_percent,
            'error_message': job.error_message, 'updated_at': job.updated_at,
        })

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel(self, request, pk=None):
        job = self.get_object()
        from django.core.cache import cache
        cache.set(f'generation_cancel:{job.id}', True, timeout=3600)
        job.status = 'cancelled'; job.save(update_fields=['status'])
        return Response({'status': 'cancelled'})

    def get_serializer_class(self):
        return TaskGenerationJobDetailSerializer if self.action == 'retrieve' else TaskGenerationJobSerializer
```

## 6.3 Роутинг (`ai_analysis/urls.py`)

```python
router.register('generation', TaskGenerationJobViewSet, basename='generation')
# ВАЖНО: регистрировать ДО пустого префикса ProjectAnalysisViewSet (router '' должен идти последним)
```
Итоговые пути под существующим include `api/v1/analysis/`:
- `POST /api/v1/analysis/generation/run/`
- `GET  /api/v1/analysis/generation/{id}/status/`
- `POST /api/v1/analysis/generation/{id}/cancel/`
- `GET  /api/v1/analysis/generation/{id}/` (detail: plan + critical_points)

> Сверить фактический include-префикс в `backend/config/urls.py` (в карте — `analysis`). Если там `ai_analysis` —
> поправить пути и фронт соответственно.

## 6.4 Чтение дерева — расширить `tasks` сериализаторы

Само дерево читается через существующие `tasks`-viewset'ы (epics/tasks/board), но `SubTask` теперь вложенный.
В `backend/apps/tasks/serializers.py`:
```python
class SubTaskSerializer(serializers.ModelSerializer):
    children = serializers.SerializerMethodField()
    class Meta:
        model = SubTask
        fields = ['id', 'task', 'parent', 'title', 'description', 'status', 'estimated_hours',
                  'order', 'depth', 'is_leaf', 'complexity_score', 'agent_prompt', 'children']
    def get_children(self, obj):
        # ограничить рекурсию (depth guard ≤ 10), сериализовать obj.children.all()
        return SubTaskSerializer(obj.children.all(), many=True, context=self.context).data
```
Также добавить `agent_prompt` / `agent_prompt_status` в `Task` сериализаторы (detail).
Решить: рекурсивная вложенность в API **или** плоский список с `parent` (фронт строит дерево). Рекомендация —
плоский список из листового запроса + сборка на фронте проще кэшируется; рекурсивный вариант удобнее для разового
рендера. Выбрать одно и задокументировать.

## Критерии готовности

- [ ] `run` создаёт `ProjectAnalysis`+`TaskGenerationJob`, отдаёт 202, ставит таск в очередь.
- [ ] `status` отдаёт счётчики + `progress_percent`; доступ скоупится по проекту.
- [ ] `cancel` ставит Redis-флаг и `CANCELLED`.
- [ ] `SubTask` сериализуется с `children`/`parent`/`agent_prompt`; глубина не уходит в бесконечную рекурсию.
- [ ] `drf-spectacular` схема (`/api/docs/`) не падает.

## Подводные камни

- Скоуп queryset обязателен (правило конституции) — и для джобов, и для дерева.
- Валидация `depth` (3..10) и `*_tier` (только ключи из `settings.AI_MODEL_TIERS`) на входе `run`.
- Рекурсивный сериализатор без depth-guard → риск тяжёлых запросов; `prefetch_related('children')` для N+1.
