# TaskParser (fikr-flow)

AI-powered project estimator: analyzes a technical spec (TZ) or meeting recording and produces complexity, timeline, budget, team composition, and an auto-generated contract.

## Constitution (always loaded)

Core principles and the tech-stack reference are inlined below via `@` — treat them as mandatory context for every task.

@docs/constitution/core-principles.md
@docs/constitution/architecture/tech-stack.md

## Behavioral Rules (`.claude/rules/`)

Behavioral guidance lives in `.claude/rules/`. Global rules (`forbidden.md`, `git.md`, `linting.md`)
load every session. Path-scoped rules (`backend.md`, `frontend.md`, `ai.md`) apply when you touch
matching files.

## Deep-Dive References

Read on demand — when your task touches the relevant area:

| Topic | File |
|-------|------|
| AI pipeline (LangChain, Gemini, context builder, Whisper) | `docs/constitution/architecture/ai-pipeline.md` |
| Data models (all fields, enums, relationships) | `docs/constitution/architecture/data-models.md` |
| Git workflow | `docs/constitution/governance/git-workflow.md` |
| Trace files | `docs/constitution/governance/trace-instructions.md` |
| Full ToC | `docs/constitution/README.md` |

## Project Shape — Know Where You Are

This is a **Django + React** project, not a monolith you run with one command. The pieces run as
separate processes, and `manage.py` lives at the **repo root**, not inside `backend/`.

| Piece | How it runs | Notes |
|---|---|---|
| PostgreSQL + Redis | `docker compose up -d` | Only these two are containerized. Custom ports: PG `5489`, Redis `6389`. |
| Django API | `python manage.py runserver` (from repo root) | Serves `/api/v1/` + admin; WhiteNoise serves the built React SPA. |
| Celery worker | `celery -A config worker -l info` (from `backend/`) | Runs ALL AI tasks. Without it, analysis/transcription never completes. |
| React frontend | `cd frontend && npm run dev` | Vite dev server on `:5173`. |

The web/celery/beat services are **not** in `docker-compose.yml` — run them yourself.
