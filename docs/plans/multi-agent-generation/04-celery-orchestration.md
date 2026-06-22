# 04 — Celery-оркестрация

**Цель:** реализовать фоновый граф тасков для рекурсивной параллельной генерации дерева неизвестной глубины с
надёжным прогрессом, ретраями и отменой.
**Зависит от:** `02` (модели), `03` (фабрика), `05` (функции агентов). **Нужен для:** `06`, `08`.

## 4.1 Новый пакет `backend/apps/ai_analysis/generation/`

```
generation/
  __init__.py
  tasks.py     ← Celery-таски (этот файл)
  agents.py    ← LLM-функции оркестратора/воркера (см. 05)
  schemas.py   ← Pydantic-схемы структурированного вывода (см. 05)
```
Celery autodiscover ищет `<app>/tasks.py`. Чтобы найти таски из подпакета — **реэкспортировать** их в
`backend/apps/ai_analysis/tasks.py`: `from apps.ai_analysis.generation.tasks import *  # noqa` (или явный список),
либо добавить модуль в `app.conf.imports` в `config/celery.py`.

## 4.2 Ключевой паттерн: `self.replace(chord(group(...), join))` на каждом уровне

**Проблема:** дерево неизвестной заранее ширины/глубины. Классические ловушки:
- `chord`-callback срабатывает по завершении header-группы, но **динамически добавленные внутри header-тасков
  подзадачи в chord не входят** → callback не ждёт их. Наивный `group.apply_async()` внутри таска ломает ожидание.
- Построить гигантский статичный `chord(group(chord(...)))` заранее нельзя — детей узнаём только после ответа LLM.

**Решение:** воркер, узнав N детей, **заменяет себя** на `chord(group(child_sigs), join)` через `self.replace(...)`.
`self.replace` встраивает замену на место исходного таска в канве → родительский chord корректно ждёт **всё**
заменённое поддерево. Это канонический способ «chord ждёт динамически порождённые подзадачи».

## 4.3 Граф тасков (`generation/tasks.py`)

```python
@shared_task(bind=True)
def run_generation_job(self, job_id):
    # status=PLANNING, затем вызвать orchestrate (или объединить)
    orchestrate.delay(job_id)

@shared_task(bind=True, max_retries=3, default_retry_delay=30, acks_late=True)
def orchestrate(self, job_id):
    job = TaskGenerationJob.objects.select_related('project').get(id=job_id)
    if _is_cancelled(job_id): return
    _set_status(job_id, 'planning', phase='Построение плана')
    plan = run_orchestrator(job.project, job.depth, ...)     # СИЛЬНАЯ модель (см. 05)
    _write_analysis(job.analysis, plan)                      # оценка → ProjectAnalysis (см. 08)
    epics = _create_epics(job.project, plan)                 # Epic[] (L1)
    _init_totals(job_id, plan, epics)                        # total_nodes = эвристическая оценка
    _set_status(job_id, 'generating', phase='Декомпозиция эпиков')
    chord(
        (expand_epic.s(job_id, str(e.id)) for e in epics),
        finalize_generation_job.s(job_id),
    ).apply_async()

@shared_task(bind=True, max_retries=5, acks_late=True)
def expand_epic(self, job_id, epic_id):
    if _is_cancelled(job_id): return
    tasks = decompose_into_tasks(job_id, epic_id)            # ВОРКЕР: epic → Task[] (L2)
    _bump_completed(job_id, n=len(tasks))
    job = TaskGenerationJob.objects.get(id=job_id)
    if job.depth > 2 and tasks:
        sigs = [expand_node.s(job_id, str(t.id), 2) for t in tasks]
        raise self.replace(chord(group(sigs), noop_join.s()))
    # иначе листья на L2 → промты
    for t in tasks:
        raise_leaf = generate_leaf_prompt.s(job_id, str(t.id), 'task')
    # (если депт=2 — пометить tasks листами и сгенерить промты через group)

@shared_task(bind=True, max_retries=5, acks_late=True)
def expand_node(self, job_id, parent_id, level):
    if _is_cancelled(job_id): return
    children = decompose_node(job_id, parent_id, level)      # ВОРКЕР: parent → SubTask[] (level+1)
    _bump_completed(job_id, n=len(children))
    job = TaskGenerationJob.objects.get(id=job_id)
    sigs = []
    for ch in children:
        if (not ch.is_leaf) and (level + 1 < job.depth):
            sigs.append(expand_node.s(job_id, str(ch.id), level + 1))
        else:
            ch.is_leaf = True; ch.save(update_fields=['is_leaf'])
            sigs.append(generate_leaf_prompt.s(job_id, str(ch.id), 'subtask'))
    if sigs:
        raise self.replace(chord(group(sigs), noop_join.s()))

@shared_task(bind=True, max_retries=5, acks_late=True)
def generate_leaf_prompt(self, job_id, node_id, kind):
    if _is_cancelled(job_id): return
    make_leaf_prompt(node_id, kind)                         # ВОРКЕР: пишет agent_prompt (см. 05)
    _bump_completed(job_id, n=1)

@shared_task
def noop_join(*args):
    return True                                             # тривиальное тело промежуточных chord'ов

@shared_task(bind=True)
def finalize_generation_job(self, *args, job_id=None):
    # args приходят от верхнего chord; job_id передать через .s(job_id)
    with transaction.atomic():
        job = TaskGenerationJob.objects.select_for_update().get(id=job_id)
        job.status = 'finalizing'; job.save(update_fields=['status'])
    _rollup_hours(job_id)                                   # суммы часов epic/task из детей
    _reconcile_totals(job_id)                               # total_nodes = реальный счёт
    job = TaskGenerationJob.objects.get(id=job_id)
    job.status = 'completed_with_warnings' if job.failed_nodes else 'completed'
    job.current_phase = 'Готово'
    job.save(update_fields=['status', 'current_phase'])
```
> Псевдокод. Точная передача `job_id` в chord-body: `chord(header, finalize_generation_job.s(job_id=job_id))` или
> позиционно — реализатору выбрать единый стиль. `noop_join` обязателен (chord требует body на промежуточных уровнях).

## 4.4 Атомарные счётчики (гонки параллельных воркеров)

Только `F()`-выражения, без read-modify-write:
```python
def _bump_completed(job_id, n=1, failed=0):
    TaskGenerationJob.objects.filter(id=job_id).update(
        completed_nodes=F('completed_nodes') + n,
        failed_nodes=F('failed_nodes') + failed,
        updated_at=timezone.now(),
    )
```
`F()` → `UPDATE ... SET completed_nodes = completed_nodes + n` (Postgres сериализует атомарно, `select_for_update`
не нужен для чистого инкремента). `progress_percent` считается на чтении (`02`). `total_nodes`:
- `orchestrate` ставит **оценку** (эвристика: `epics × avg_tasks × branching^(depth-2)`, с капом);
- `finalize` (и опц. `expand_node`) корректирует `total_nodes` под реальный счёт через `F()`/`update`, чтобы бар
  не перескакивал 100% — `progress_percent` клампится ≤99 до `COMPLETED`.

## 4.5 Частичный сбой, ретраи, rate-limit, конкуррентность

- Воркеры: `@shared_task(bind=True, max_retries=5, acks_late=True)`. На ошибке LLM —
  `self.retry(exc=exc, countdown=_backoff(self.request.retries))`, где
  `_backoff(r) = min(60 * 2**r, 600) + random.uniform(0, 10)` (экспонента + jitter под free-429).
- **Сбой не валит джоб:** после исчерпания `max_retries` воркер **ловит** финальную ошибку, помечает узел
  `failed`, `_bump_completed(failed=N)` и **возвращается нормально** (не ре-raise) → chord завершается →
  `finalize` ставит `COMPLETED_WITH_WARNINGS`.
- **Очередь и конкуррентность:** маршрутизировать таски генерации в очередь `ai_generation`
  (`@shared_task(..., queue='ai_generation')` или `task_routes` в `config/celery.py`); запускать **отдельный**
  воркер: `cd backend && celery -A config worker -Q ai_generation -c 2 --prefetch-multiplier 1 -l info`.
- **Rate-limit на таск:** `CELERY_TASK_ANNOTATIONS = {'apps.ai_analysis.generation.tasks.expand_node':
  {'rate_limit': '8/m'}, ...}` (подстроить под RPM провайдера). OpenRouter `models[]` failover (`03`) — первый
  уровень защиты.
- `CELERY_TASK_ACKS_LATE=True` + `prefetch_multiplier=1` (`03`) → упавший воркер переочередит узел, не потеряет.

## 4.6 Завершение, отмена, watchdog

- **Завершение — два сигнала:** (1) chord-callback `finalize_generation_job` через цепочку `self.replace`;
  (2) safety-net: в `finalize` ассерт `completed + failed >= total`.
- **Watchdog (Celery Beat, `django_celery_beat` уже стоит):** периодический `reap_stuck_generation_jobs` переводит
  джобы в `GENERATING` с `updated_at` старше ~20 мин в `FAILED` (страховка от потерянного chord-callback).
- **Отмена:** API ставит Redis-флаг `generation_cancel:{job_id}` (`cache.set(..., True, timeout=3600)`) и
  `status=CANCELLED`; каждый воркер в начале вызывает `_is_cancelled(job_id)` и выходит (кооперативно — `revoke`
  по динамическому поддереву ненадёжен).

## 4.7 Анти-runaway

В `agents.py` (`05`): cap детей на узел (≤8) и общий cap узлов на джоб (напр. ≤2000); оркестратор инструктируется
держать ветвление умеренным. При достижении капа — пометить остаток листьями и залогировать (не молча обрезать).

## Критерии готовности

- [ ] Дерево depth=4 строится; `finalize` срабатывает строго после последнего листа.
- [ ] `completed_nodes` растёт атомарно при параллельных воркерах; бар не превышает 100%.
- [ ] Битый воркер → джоб `COMPLETED_WITH_WARNINGS`, `failed_nodes>0`, дерево частично построено.
- [ ] Отмена в середине → `CANCELLED`, новые воркеры не стартуют.
- [ ] Watchdog зарегистрирован в Beat-расписании.

## Подводные камни

- **Главное:** не использовать `group.apply_async()` внутри таска и ждать его наверху — только `self.replace`.
- chord требует result backend — у нас Redis (db2), есть. Но потерянные chord-callback'и — известный режим отказа
  Redis-бэкенда → watchdog обязателен.
- `self.replace(...)` нужно **`raise`** (он бросает `Ignore`-подобное управление) — следовать сигнатуре Celery.
- Передача `job_id` в `finalize` через `.s(job_id=...)`; не полагаться на порядок результатов chord.
- Все обращения к БД из воркеров — короткие транзакции; не держать `select_for_update` на время LLM-вызова.
