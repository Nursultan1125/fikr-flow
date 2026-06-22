# Forbidden Actions

Hard constraints, loaded every session.

- Never commit or push without explicit user confirmation.
- Never force-push to `main` (it is the only long-lived branch and is the protected default).
- Never create or commit a `.env` file, and never hardcode secrets / API keys. Secrets come from
  `env()` reading the root `.env`; document new keys in `.env.example` with a placeholder value only.
- Never call an AI model (Gemini / Whisper) synchronously inside a view or serializer — AI runs only
  inside Celery tasks. A request must return immediately and the frontend polls for status.
- Never call `gemini_service` directly for a new feature — go through `langchain_service` with a
  Gemini fallback (see `.claude/rules/ai.md`).
- Never manually concatenate project text for a prompt — use `build_project_context()` /
  `build_optimised_context()`.
- Never hardcode a Gemini model name — read `settings.GEMINI_MODEL`.
- Never hardcode the response language — read `project.preferred_language` (`'ru'` | `'en'`, default `'ru'`).
- Never re-run an AI summarization that is already cached — persist `ProjectDocument.summary` to the DB
  and reuse it; re-spending tokens is a bug.
- Never return a ViewSet queryset unfiltered by access — always scope to
  `Q(owner=user) | Q(members__user=user)`.
- Never `pip install` ad hoc — `pyproject.toml` (Poetry) is the source of truth; add the dep there and
  keep `backend/requirements.txt` in sync.
- Never invent a Python linter command — none is configured (no ruff/black/flake8). See `linting.md`.
- Never run `manage.py` from inside `backend/` — it lives at the repo root.
