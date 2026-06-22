# AI Pipeline — LangChain, Gemini, Whisper, Context

The most complex and error-prone subsystem. Lives in `backend/apps/ai_analysis/` (plus `chat/` and the
`audio/` transcription path). Every AI call runs inside a **Celery task**, never in a request cycle.

## Why it exists

The product's value is turning unstructured input (a technical spec, uploaded docs, a meeting
recording) into a structured estimate (complexity, hours, budget, team, timeline) and downstream
artifacts (contracts, TZ, tasks). LangChain orchestrates Gemini for the text reasoning; Whisper handles
speech-to-text locally so transcription costs nothing and needs no key.

## Files

| File | Role |
|---|---|
| `langchain_service.py` | Primary AI implementation — all LangChain functions + helpers. |
| `gemini_service.py` | Raw Gemini fallback (`gemini_service`). Used only via `ImportError` fallback. |
| `context_builder.py` | `build_project_context(project, language, optimised=True)` — the only sanctioned way to assemble prompt context. |
| `tasks.py` | Celery wrappers: `analyze_project_task`, `process_audio_task`, `generate_contract_task`, `generate_tz_task`. |

## Request → result data flow

```
View (@action)            Celery worker                         DB
   │  task.delay(ids)        │
   │  set status=pending ───►│ status=processing
   └─ returns 202 immediately│
                             │ build_optimised_context(project)
                             │   ├─ doc summaries: Redis → DB → LangChain MapReduce
                             │   └─ latest completed ProjectAnalysis, tasks, transcripts
                             │ LangChain → Gemini (settings.GEMINI_MODEL)
                             │ _clean_json(response) → json.loads
                             │ persist result ─────────────────► status=completed / failed
Frontend polls getStatus() every 3s ◄──────────────────────────┘
```

## `langchain_service.py` functions

| Function | Purpose | Approx token cost |
|---|---|---|
| `summarise_document(text, title, language, cache_key)` | MapReduce summary of one doc | Once, then cached |
| `build_optimised_context(project, language)` | Assemble project context from cached summaries | ~0 if cached |
| `analyse_project_with_langchain(project, language)` | Full estimate → JSON | ~5–10k |
| `generate_tz_with_langchain(project, language)` | Professional TZ (GOST 34.602-89) | ~5–10k |
| `split_task_with_langchain(title, desc, hours, lang)` | Split a task into subtasks → JSON | ~500 |
| `chat_with_project(project, message, db_history, language)` | Conversational chain | ~2–5k |
| `get_chat_memory(project_id)` / `clear_chat_memory(project_id)` | `ConversationBufferWindowMemory(k=10)` | — |
| `build_full_context(project)` | Raw, unsummarized context — debug only | very high |

`build_project_context()` (in `context_builder.py`) is the public entry — it delegates to
`build_optimised_context()` when `optimised=True` (default) and to the full builder otherwise.

## Context contents (in order)

1. Project name + description
2. Technical spec (truncated ~3k chars)
3. Uploaded document summaries (from DB → Redis → LangChain MapReduce)
4. Audio transcripts (summarized if long)
5. Tasks where `included_in_estimate=True` (up to ~30)
6. Latest completed `ProjectAnalysis` (complexity, hours, price, team, risks, recommendations)

## The LLM instance

`_get_llm(temperature=0.2)` returns `ChatGoogleGenerativeAI(model=settings.GEMINI_MODEL,
google_api_key=settings.GEMINI_API_KEY, temperature=…, convert_system_message_to_human=True)`.
Use `temperature=0.1` for JSON, `0.2–0.3` for prose. **Never hardcode the model name.**

## Whisper transcription

Runs locally (`WHISPER_MODEL`, `WHISPER_DEVICE`), no API key. The model file downloads on first use
(e.g. `small` ≈ 460 MB). `process_audio_task` transcribes, stores `transcript` +
`transcript_segments`, then calls Gemini to extract tasks into `extracted_tasks_data`. Status walks
`uploaded → processing → transcribed → extracting → completed` (or `failed`).

## Gotchas (concrete — these have already bitten)

- **`ChatPromptTemplate` `{}` trap:** it parses every `{...}` as a variable. Project context contains
  JSON/code/stray braces → `Input to ChatPromptTemplate is missing variables`. If the string is already
  built, pass `SystemMessage`/`HumanMessage` straight to `llm.invoke([...])`. Use templates only for
  real runtime variables.
- **Map-reduce chains are broken** under LangChain 0.3 + Pydantic v2: `load_summarize_chain`/`LLMChain`
  fail with `document_variable_name text was not found in llm_chain input_variables: []`. Do manual
  map-reduce with direct `llm.invoke()` calls.
- **Gemini fences JSON** in ```` ```json ````. Always run `_clean_json()` before `json.loads()`.
- **Double-spend on summaries:** if you skip the Redis/DB cache lookup you re-pay for every
  summarization. Check `cache.get('doc_summary:{id}')` and `ProjectDocument.summary` first; persist
  after generating.
- **Sync AI = frozen request.** If you ever feel tempted to call the LLM in a view to "keep it simple",
  don't — move it to a Celery task and poll.

## What NOT to do

- Don't call `gemini_service` directly for new features (see `.claude/rules/ai.md`).
- Don't concatenate project text by hand — use `build_project_context()`.
- Don't hardcode the model name or response language.
- Don't run AI in a view/serializer.
