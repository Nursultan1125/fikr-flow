# Core Principles

Non-negotiable rules for every task in this repo. Each is something an agent would plausibly get wrong
without being told.

## 1. Trace File Requirement

Any implementation task that will produce a commit gets a trace file in `docs/traces/`, created
**before** writing code. Q&A, review, and docs-only changes do not. One trace per feature branch —
search `docs/traces/` first and update an existing one rather than duplicating. Full spec:
`governance/trace-instructions.md`.

## 2. Search First, Code Second

Before writing anything, read the relevant constitution docs and the actual code. The cursor rules in
`.cursor/rules/` predate this constitution and contain **stale facts** (wrong Gemini model, wrong
docker service list) — trust the code and this constitution over them.

## 3. Never-Invent Rule

Do not invent model names, API endpoints, env var names, library behavior, or tooling. Specifically:
read the Gemini model from `settings.GEMINI_MODEL`; there is **no Python linter configured** — do not
run ruff/black/mypy as if there were. If you can't confirm a detail in the code, verify it before
relying on it.

## 4. AI Runs Async, Through LangChain, On Cached Context

- All AI calls (Gemini, Whisper) happen inside **Celery tasks**, never in a request cycle.
- New AI features go through `langchain_service` with a raw-Gemini `ImportError` fallback — never call
  `gemini_service` directly.
- Build prompt context with `build_project_context()` and reuse cached summaries; re-spending tokens on
  already-summarized content is a bug.

## 5. Data Access Safety

Every ViewSet queryset is scoped to projects the user owns or is a member of
(`Q(owner=user) | Q(members__user=user)`). A model that hangs off a project is reachable only through
an accessible project. Never expose another user's project data.

## 6. Secrets & Configuration

Secrets live only in the root `.env`, read via `env()`. Never commit `.env`, never hardcode a key, and
document any new variable in `.env.example` with a placeholder. `pyproject.toml` (Poetry) is the
dependency source of truth.

## 7. Localization by Project, Not by Default

User-facing language is driven by `project.preferred_language` (`'ru'` | `'en'`, default `'ru'`).
Frontend UI text is Russian by default. Never hardcode a language in prompts or UI strings that should
follow the project.

## 8. Living Document Rule

When you discover a gotcha that would waste a future agent's time, or change architecture in a way that
contradicts these docs, update the constitution in the same change. A trace `Blockers / Gotchas` entry
that's broadly useful should be promoted into the relevant deep-dive or rule file.
