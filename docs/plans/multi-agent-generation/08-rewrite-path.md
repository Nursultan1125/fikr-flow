# 08 — Переписывание старого пайплайна

**Цель:** заменить одношаговый `analyze_project_task` новой мультиагентной генерацией, не сломав существующие точки
вызова. **Зависит от:** `02`, `04`, `05`. **Связано с:** `06`.

## Что было

`analyze_project_task(self, project_id, analysis_id)` (`backend/apps/ai_analysis/tasks.py`, ~8–113):
1. `ProjectAnalysis.status='processing'`;
2. `analyse_project_with_langchain(project)` (fallback на raw Gemini);
3. маппинг полей оценки в `ProjectAnalysis` (строки ~46–67);
4. цикл создания `Epic`/`Task`/`SubTask` из `data['epics']` (строки ~70–100);
5. `status='completed'`, ретраи на исключении.
Эндпоинт `run_analysis` (`ai_analysis/views.py`, ~25–53) создаёт `ProjectAnalysis` и зовёт `.delay()`.

## Что делаем

| Компонент | Решение |
|---|---|
| `ProjectAnalysis` | **Остаётся** хранилищем оценки. Её пишет **оркестратор** — переиспользуем маппинг полей из шагов 3 старого таска (вынести в `_write_analysis(analysis, plan)`). Схему `ProjectAnalysis` НЕ меняем. |
| Создание Epic/Task/SubTask | Убираем из `analyze_project_task`; теперь это делают воркеры (`04`/`05`). |
| `analyze_project_task` | Превращаем в **тонкий shim**: создаёт `TaskGenerationJob(depth=3, analysis=<тот же>)` и вызывает `run_generation_job`. Помечаем deprecated в docstring. Так старый эндпоинт и любые вызовы продолжают работать. |
| `run_analysis` эндпоинт | Оставляем рабочим (теперь под капотом — мультиагентный джоб через shim). Новый first-class вход — `generation/run` (`06`). Фронт мигрирует `analysis/run` → `analysis/generation/run`. |
| `gemini_service` (raw fallback) | Не трогаем; остаётся как fallback внутри `_structured_invoke`/фабрики. |
| `build_optimised_context` | Переиспользуем в оркестраторе без изменений. |
| `build_full_context` / `_append_task_lines` | Обновить: рекурсивно рендерить вложенные `SubTask.children` (сейчас плоский `task.subtasks.all()`). Аддитивно. |

## Shim (эскиз)

```python
@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def analyze_project_task(self, project_id, analysis_id):
    """DEPRECATED: делегирует в мультиагентный пайплайн (см. generation/). Оставлен для обратной совместимости."""
    job = TaskGenerationJob.objects.create(
        project_id=project_id, analysis_id=analysis_id, depth=3, status='queued')
    run_generation_job.delay(str(job.id))
```

## Порядок (чтобы не сломать прод между шагами)

1. Сначала реализовать новый пайплайн (`02`→`05`) и `_write_analysis` (вынести маппинг, но старый цикл пока жив).
2. Затем заменить тело `analyze_project_task` на shim (старый цикл создания задач удалить).
3. Обновить `run_analysis`, если нужно (можно оставить как есть — он зовёт `analyze_project_task`).
4. Обновить `build_full_context` для вложенных подзадач.

## Критерии готовности

- [ ] `ProjectAnalysis` заполняется оркестратором (оценка корректна, как раньше).
- [ ] Старый эндпоинт `analysis/run` всё ещё создаёт задачи — но уже через мультиагентный джоб.
- [ ] `build_full_context` показывает вложенные подзадачи (проверить на дереве depth≥4).
- [ ] Нет дубля создания Epic/Task/SubTask (старый цикл удалён).

## Подводные камни

- Не удалять `analyze_project_task` совсем — на него могут ссылаться `run_analysis`, тесты, фронт. Только заменить тело.
- `_write_analysis` должен ставить `ProjectAnalysis.status` корректно (`processing`→`completed`/`failed`) в рамках
  нового потока (статус оценки vs статус джоба — это разные сущности; не путать).
- Следить, чтобы оценка писалась один раз (в `orchestrate`), а не повторно воркерами.
