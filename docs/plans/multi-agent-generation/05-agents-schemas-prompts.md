# 05 — Агенты, схемы, промты

**Цель:** реализовать LLM-функции оркестратора и воркеров с надёжным структурированным выводом.
**Зависит от:** `03` (фабрика). **Нужен для:** `04`.

## 5.1 Файлы

- `backend/apps/ai_analysis/generation/agents.py` — функции, дёргающие LLM.
- `backend/apps/ai_analysis/generation/schemas.py` — Pydantic v2 модели вывода.

## 5.2 Pydantic-схемы (`schemas.py`)

Держать схемы **неглубокими** (один уровень `children` за вызов) — Gemini/free-модели плохо отдают глубоко
вложенный JSON.

```python
from pydantic import BaseModel, Field

class EpicOutline(BaseModel):
    title: str
    description: str = ''
    complexity: int = 5
    estimated_hours: float = 0

class OrchestratorPlan(BaseModel):
    # поля оценки — зеркалят ProjectAnalysis (см. 08), чтобы оркестратор писал и оценку
    overall_complexity: int = 0
    total_hours_min: float = 0
    total_hours_max: float = 0
    team_composition: list[dict] = Field(default_factory=list)
    price_min: float = 0
    price_max: float = 0
    timeline_days_min: int = 0
    timeline_days_max: int = 0
    risks: list[dict] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    executive_summary: str = ''
    critical_points: list[str] = Field(default_factory=list)
    epics: list[EpicOutline] = Field(default_factory=list)

class ChildNode(BaseModel):
    title: str
    description: str = ''
    complexity: int = 3
    estimated_hours: float = 0
    is_leaf: bool = False           # модель сама подсказывает, атомарна ли задача

class NodeDecomposition(BaseModel):
    children: list[ChildNode] = Field(default_factory=list)

class LeafPrompt(BaseModel):
    agent_prompt: str               # готовый промт для кодинг-агента
```

## 5.3 Надёжный структурированный вывод (`agents.py`)

`with_structured_output` поддержан провайдерами неравномерно → **try + fallback** на ручной парсинг (как в
существующем коде: `_clean_json` + `json.loads`).

```python
def _structured_invoke(llm, schema, messages):
    try:
        return llm.with_structured_output(schema).invoke(messages)   # native JSON/tool mode
    except Exception:
        resp = llm.invoke(messages)                                  # fallback
        from apps.ai_analysis.langchain_service import _clean_json
        return schema.model_validate(json.loads(_clean_json(resp.content)))
```
- Промты всегда явно требуют «верни ТОЛЬКО валидный JSON, без markdown» (как `analyse_project_with_langchain`).
- Сообщения — `SystemMessage` / `HumanMessage` **напрямую**, не `ChatPromptTemplate` (ловушка `{}` в тексте ТЗ).
- Дизайн **не зависит** от успеха `with_structured_output` — fallback всегда есть.

## 5.4 Функции агентов

```python
def run_orchestrator(project, depth, language='ru') -> OrchestratorPlan:
    llm = get_llm(tier='orchestrator', temperature=0.2)
    context = build_optimised_context(project, language=language)   # переиспользуем, кэш summaries
    sys = SystemMessage("Ты — ведущий технический менеджер. Построй стратегический план: эпики верхнего уровня, "
                        "критические моменты/риски, и project-оценку. Верни только JSON по схеме.")
    human = HumanMessage(f"Контекст проекта:\n{context}\n\nГлубина детализации: {depth}. Язык: {language}.")
    return _structured_invoke(llm, OrchestratorPlan, [sys, human])

def decompose_into_tasks(job_id, epic_id) -> list[Task]:
    # ВОРКЕР: epic → Task[] (L2). Берёт epic + краткий контекст проекта, NodeDecomposition, создаёт Task-строки.
    ...

def decompose_node(job_id, parent_id, level) -> list[SubTask]:
    # ВОРКЕР: parent (Task или SubTask) → SubTask[] (depth=level+1, parent FK). NodeDecomposition.
    # Уважать cap детей (≤8) и общий cap узлов джоба (≤2000) — остаток помечать листьями + log.
    ...

def make_leaf_prompt(node_id, kind):
    # ВОРКЕР: для листа собирает контекст (проект + цепочка родителей) и пишет node.agent_prompt (LeafPrompt).
    # kind ∈ {'task','subtask'} — куда писать (Task.agent_prompt / SubTask.agent_prompt).
    ...
```

**Контекст воркеров — экономный:** не пересобирать полный контекст на каждый узел. Передавать: краткое имя/описание
проекта + путь родителей (epic.title → task.title → …) + план оркестратора (`job.plan`). Полный
`build_optimised_context` — только для оркестратора. Это критично против rate-limit/токенов.

**Локализация:** язык из `project.preferred_language` (`ru`|`en`, default `ru`) — не хардкодить.

## 5.5 Содержание `agent_prompt` (лист)

Промт для внешнего кодинг-агента должен быть самодостаточным: что сделать, контекст (стек проекта, родительская
задача), критерии приёмки, ограничения. Опираться на стиль существующего `generate_task_description` (бизнес →
техдизайн → реализация), но компактнее и в формате «инструкция агенту».

## Критерии готовности

- [ ] `run_orchestrator` возвращает `OrchestratorPlan` с эпиками + оценкой + критическими моментами.
- [ ] `decompose_*` создают строки БД с корректными `parent`/`depth`; уважают капы.
- [ ] `make_leaf_prompt` пишет непустой `agent_prompt`.
- [ ] При отказе `with_structured_output` срабатывает fallback-парсинг (проверить на free-модели без tool-calling).

## Подводные камни

- Схемы держать плоскими; не просить LLM строить всё дерево за один вызов — только следующий уровень.
- `is_leaf` от модели — подсказка, но финальное решение о листе принимает оркестрация по `job.depth` (`04`).
- Не ре-суммаризировать уже кэшированные документы (правило конституции) — `build_optimised_context` это уже умеет.
- Температура низкая (0.1–0.2) для детерминированного JSON.
