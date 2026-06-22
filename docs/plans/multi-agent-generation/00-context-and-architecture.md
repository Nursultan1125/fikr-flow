# 00 — Контекст и архитектура

## Зачем (проблема)

Сейчас задачи проекта создаёт **один** Celery-таск `analyze_project_task`
(`backend/apps/ai_analysis/tasks.py`, строки ~8–113): один вызов Gemini одновременно считает оценку
(бюджет/команда/сроки → `ProjectAnalysis`) и возвращает плоское дерево `epics → tasks → subtasks`, которое тут же
материализуется в БД. Одна модель за один проход плохо совмещает «стратегическое мышление» (критические моменты,
архитектура) и детальное дробление десятков веток → слабая, неглубокая декомпозиция.

## Цель (что делаем)

Переписать пайплайн на **мультиагентную** схему:

- **Оркестратор** (сильная модель, 1–2 вызова) → общий план, критические моменты, project-оценка, деление на эпики.
- **Воркеры** (слабые модели, десятки вызовов) → параллельная **рекурсивная** декомпозиция веток до настраиваемой
  глубины **3–10**.
- **Листовые** узлы получают экспортируемый **`agent_prompt`** — готовый промт для внешнего кодинг-агента.
- Всё в **фоне** (Celery); фронт показывает **гранулярный прогресс-бар** (`completed_nodes / total_nodes`).
- **Мультипровайдер**: разные тиры моделей через шлюз OpenRouter (+ прямые провайдеры и Gemini как fallback).

## Согласованные с заказчиком решения

| Вопрос | Решение |
|---|---|
| Что делать со старым пайплайном | **Переписать целиком** (оркестратор пишет оценку в `ProjectAnalysis`, воркеры создают дерево). См. `08-rewrite-path.md`. |
| Что значит «глубина 3–10» | **Вложенная декомпозиция**: Epic(L1)→Task(L2)→дерево `SubTask` (L3..L10 через self-FK `parent`). У листьев — экспортируемый промт. См. `02`. |
| Модели | **Мультипровайдер**, основной — шлюз **OpenRouter** (китайские модели: DeepSeek, Qwen3, GLM); Gemini — опц. fallback. См. `01`, `03`. |

## Архитектура — поток данных

```
Фронт: POST /api/v1/analysis/generation/run/ {project_id, depth, tiers}
   │  (создаёт ProjectAnalysis(PENDING) + TaskGenerationJob(QUEUED), .delay())
   ▼  202 + job.id ──► фронт начинает поллить /generation/{id}/status/
┌───────────────────────────── Celery (очередь ai_generation) ─────────────────────────────┐
│ run_generation_job(job)  status=PLANNING                                                  │
│   └─ orchestrate(job)            ◄── СИЛЬНАЯ модель (оркестратор)                          │
│        • build_optimised_context(project)  (переиспользуем, кэш summaries)                 │
│        • пишет ProjectAnalysis (оценка), job.plan, job.critical_points                     │
│        • создаёт Epic[] (L1), total_nodes=оценка, status=GENERATING                        │
│        └─ chord( group( expand_epic(epic) ... ), finalize_generation_job )                 │
│                                                                                            │
│   expand_epic(epic)              ◄── ВОРКЕР: epic → Task[] (L2)                            │
│        └─ self.replace( chord( group( expand_node(task, lvl=2) ... ), noop_join ) )        │
│                                                                                            │
│   expand_node(parent, lvl)       ◄── ВОРКЕР рекурсивно: parent → SubTask[] (lvl+1)         │
│        • не-листья & lvl+1<depth → expand_node(child, lvl+1)                               │
│        • листья → generate_leaf_prompt(child)                                              │
│        └─ self.replace( chord( group(sigs), noop_join ) )                                  │
│                                                                                            │
│   generate_leaf_prompt(node)     ◄── ВОРКЕР: пишет node.agent_prompt, is_leaf=True         │
│                                                                                            │
│   finalize_generation_job(job)   status=FINALIZING → rollup часов, сверка total_nodes →    │
│                                  COMPLETED (или COMPLETED_WITH_WARNINGS если failed_nodes>0)│
└────────────────────────────────────────────────────────────────────────────────────────────┘
   ▲ каждый воркер атомарно (F()) инкрементит completed_nodes/failed_nodes
   ▼
Фронт: progress_percent = completed/total → двигает прогресс-бар; по COMPLETED — invalidate доски
```

## Ключевые инварианты

- **Дерево неизвестной заранее глубины/ширины** → расширяется через `self.replace(chord(group(...), join))` на
  каждом уровне (единственный паттерн, где родительский chord ждёт **динамически** порождённых детей). См. `04`.
- **Счётчики прогресса** обновляются только `F()`-выражениями (SQL-атомарно), `progress_percent` считается на
  чтении (не хранится). `total_nodes` — оценка, сверяется в `finalize`.
- **Частичный сбой воркера не валит джоб** — узел помечается failed, джоб завершается с предупреждениями.
- **AI только в Celery**; запрос отдаёт 202 сразу; фронт поллит.

## Глоссарий

- **Тир (tier)** — роль модели: `orchestrator` (сильная) или `worker` (слабая/быстрая).
- **Узел (node)** — элемент дерева: Epic / Task / SubTask.
- **Лист (leaf)** — узел, который воркер решил не дробить дальше (`is_leaf=True`); ему генерится `agent_prompt`.
- **Джоб (job)** — `TaskGenerationJob`, одна сессия генерации с прогрессом и статусом.
- **Шлюз (gateway)** — OpenRouter: один ключ/эндпоинт на много моделей с авто-failover.

## Затрагиваемые части кода (карта)

| Область | Путь | Что с ним |
|---|---|---|
| LLM-сервис | `backend/apps/ai_analysis/langchain_service.py` | `_get_llm` делегирует в фабрику; `build_full_context` учит вложенные SubTask |
| Celery-таски (старые) | `backend/apps/ai_analysis/tasks.py` | `analyze_project_task` → shim; реэкспорт новых тасков |
| Модели AI | `backend/apps/ai_analysis/models.py` | + `TaskGenerationJob` |
| Модели задач | `backend/apps/tasks/models.py` | `SubTask.parent/depth/is_leaf/agent_prompt`, `Task.agent_prompt(_status)` |
| Новый пакет | `backend/apps/ai_analysis/generation/` | `tasks.py`, `agents.py`, `schemas.py` |
| Фабрика | `backend/apps/ai_analysis/model_factory.py` | новый |
| Settings | `backend/config/settings/base.py` | тиры, ключи, Celery acks_late/prefetch |
| API | `backend/apps/ai_analysis/{views,serializers,urls}.py` | `TaskGenerationJobViewSet` |
| Frontend | `frontend/src/{types,api,pages}` | типы, API-модуль, UI, прогресс-бар |
