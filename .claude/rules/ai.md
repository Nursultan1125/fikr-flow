---
paths:
  - "backend/apps/ai_analysis/**"
  - "backend/apps/chat/**"
---

# AI Layer Rules

The single most error-prone subsystem. Read `docs/constitution/architecture/ai-pipeline.md` before
non-trivial work here.

## LangChain first, raw Gemini as fallback

```python
# ✅ new features wrap LangChain with an ImportError fallback to raw Gemini
try:
    from apps.ai_analysis.langchain_service import analyse_project_with_langchain
    result = analyse_project_with_langchain(project, language=lang)
except ImportError:
    from apps.ai_analysis.gemini_service import gemini_service
    result = gemini_service.analyze_project(project, full_context=full_context)

# ❌ never call gemini_service directly for a new feature
```

## Context

Always build context with the helpers — never concatenate text by hand:

```python
from apps.ai_analysis.context_builder import build_project_context
context = build_project_context(project, language='ru')   # optimised=True → cached summaries
```

## ChatPromptTemplate — the `{}` trap

`ChatPromptTemplate` treats every `{...}` as a template variable. Project context routinely contains
JSON / code / stray braces, which crashes with `missing variables`.

- If the content is already a finished string (f-strings resolved) → pass `SystemMessage` /
  `HumanMessage` directly to `llm.invoke([...])`. **Do not** wrap it in a template.
- Use `ChatPromptTemplate` **only** when you have real runtime variables to fill at `invoke()`.

Also: do **not** use `load_summarize_chain` / `LLMChain` for map-reduce — `input_variables` detection
is broken under LangChain 0.3 + Pydantic v2. Do manual map-reduce with direct `llm.invoke()` calls.

## Model & language

- Model name comes from `settings.GEMINI_MODEL` (default `gemini-2.5-flash`) — never hardcode.
- `temperature=0.1` for JSON output, `0.2–0.3` for prose.
- Language: `lang = getattr(project, 'preferred_language', 'ru') or 'ru'`.

## JSON from the LLM

Gemini wraps JSON in markdown fences. Always strip them with the `_clean_json()` helper before
`json.loads()`.

## Tokens

Document summaries are cached twice: Redis (`doc_summary:{id}`, 24h) and the permanent
`ProjectDocument.summary` DB field. Reuse them — never re-summarize cached content.
