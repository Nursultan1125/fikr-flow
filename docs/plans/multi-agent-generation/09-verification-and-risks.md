# 09 — Проверка и риски

**Цель:** end-to-end проверка пайплайна и реестр рисков. **Зависит от:** всех предыдущих.

## 9.1 Статические проверки (питон-линтера нет — это норма)

```
python manage.py makemigrations --check --dry-run    # нет несгенерированных миграций
python manage.py check                               # системные проверки Django
```
Фронт:
```
cd frontend && npm run lint && npm run build         # eslint zero-warnings + tsc strict
```

## 9.2 Запуск окружения

```
docker compose up -d                                 # PostgreSQL :5489, Redis :6389 (только они в compose)
python manage.py migrate                             # из КОРНЯ
python manage.py runserver                           # API :8000 (из корня)
# Celery — из backend/, ДВА воркера:
cd backend && celery -A config worker -l info                                   # общий
cd backend && celery -A config worker -Q ai_generation -c 2 --prefetch-multiplier 1 -l info  # генерация
cd backend && celery -A config beat -l info          # watchdog (reap_stuck_generation_jobs)
cd frontend && npm run dev                            # Vite :5173
```
> Без воркера `ai_generation` генерация не завершится. `web/celery/beat` НЕ в docker-compose — запускать руками.

## 9.3 E2E-сценарий (happy path)

1. Проект с `technical_spec` или загруженным документом.
2. `POST /api/v1/analysis/generation/run/` с `{project_id, depth: 4}` → **202** + `job`.
3. Поллить `…/generation/{id}/status/`: переходы
   `QUEUED → PLANNING → GENERATING → FINALIZING → COMPLETED`; `completed_nodes/total_nodes` растёт;
   `progress_percent` не превышает 100. Прогресс-бар на фронте двигается.
4. В БД: `Epic`(L1) → `Task`(L2) → вложенные `SubTask` (`parent`/`depth` до 4); у листьев `is_leaf=True` и
   непустой `agent_prompt`. `ProjectAnalysis` заполнена оценкой (бюджет/команда/сроки).
5. Кнопка «Экспорт промта» отдаёт `agent_prompt` листа.

## 9.4 E2E-сценарии (негатив)

6. **Сбой воркера:** временно подменить `WORKER_*` на битый ключ/модель → один/несколько воркеров падают после
   ретраев → джоб завершается `COMPLETED_WITH_WARNINGS`, `failed_nodes > 0`, остальное дерево построено.
7. **Отмена:** `POST …/generation/{id}/cancel/` в середине → статус `CANCELLED`, новые воркеры не стартуют.
8. **Зависание:** убить воркер `ai_generation` в середине → через ~20 мин watchdog ставит `FAILED`.
9. **Rate-limit:** на free-ключе запустить depth=6 → проверить, что OpenRouter `models[]` failover и backoff
   доводят джоб до конца (медленнее, но без падения).

## 9.5 Реестр рисков

| Риск | Митигировано |
|---|---|
| Chord не ждёт динамические подзадачи | `self.replace(chord(group(...), join))` на каждом уровне + watchdog + сверка счётчиков в `finalize` (`04`) |
| Гонки счётчиков | только `F()`-апдейты (SQL-атомарно), percent на чтении, `total_nodes` сверяется в finalize (`02`,`04`) |
| Free-лимиты (Gemini 10 RPM, Groq 1000/день) | OpenRouter `models[]` авто-failover → очередь `ai_generation` `-c 2` + `rate_limit` на таск → backoff+jitter (`03`,`04`) |
| Один воркер валит джоб | воркер глотает финальный сбой, `failed_nodes++`, `COMPLETED_WITH_WARNINGS` (`04`) |
| Structured output не поддержан free-моделью | `with_structured_output` в try/except → `_clean_json`+`json.loads` (`05`) |
| Runaway-дерево (10 × ветвление) | cap детей ≤8, общий cap узлов ≤2000; оркестратор держит ветвление умеренным (`04`,`05`) |
| Ловушка `{}` в `ChatPromptTemplate` | передаём `SystemMessage`/`HumanMessage` напрямую (`05`) |
| Потерянный chord-callback (Redis backend) | watchdog в Beat (`04`) |
| Регрессия старого пайплайна | `analyze_project_task` → shim, `run_analysis` продолжает работать (`08`) |
| Токены/деньги на больших проектах | экономный контекст воркеров (путь родителей, не полный контекст), кэш summaries (`05`) |

## 9.6 Документация конституции (после реализации)

- Создать `docs/constitution/architecture/multi-agent-generation.md` (промоут этого плана в живую доку).
- Обновить `ai-pipeline.md` (новый пайплайн + `analyze_project_task` теперь shim),
  `data-models.md` (`TaskGenerationJob`, дерево `SubTask`, `agent_prompt`),
  `.claude/rules/ai.md` (`get_llm(tier=...)` вместо прямого `_get_llm`).
- Трейс `docs/traces/multi-agent-generation.md` обновить итогами/гочами.
