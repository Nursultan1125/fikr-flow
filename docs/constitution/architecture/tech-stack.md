# Tech Stack & Architecture

## Stack Overview

| Layer | Technology |
|---|---|
| Language | Python 3.12+ (`>=3.12,<3.15`) |
| Backend | Django 6 + Django REST Framework 3.15 |
| Auth | JWT via `djangorestframework-simplejwt` (rotating + blacklist) + Djoser; login field = email |
| Database | PostgreSQL 14 (`psycopg2-binary`) |
| Queue / Cache | Celery 5 + Redis 7 (broker, result backend, cache) |
| AI (primary) | LangChain 0.3 → Google Gemini via `langchain-google-genai` |
| AI (fallback) | raw `gemini_service` |
| Transcription | OpenAI Whisper, **local/offline** (no API key) |
| Docs parsing | PyMuPDF (PDF), python-docx (DOCX) |
| API schema | drf-spectacular (Swagger at `/api/docs/`) |
| Static | WhiteNoise serves the built React SPA |
| Frontend | React 18 + Vite 5 + TypeScript (strict) + TailwindCSS |
| Frontend state | TanStack Query (server), Zustand (client/auth) |
| Dep mgmt | Poetry (`pyproject.toml` = source of truth); `backend/requirements.txt` kept in sync manually |

## Architecture Diagram

```
                    ┌──────────────────────────────┐
   Browser ───────► │  React SPA (Vite :5173 dev)   │
                    │  TanStack Query · Zustand      │
                    └──────────────┬─────────────────┘
                                   │  HTTP /api/v1/  (axios + JWT)
                                   ▼
                    ┌──────────────────────────────┐
                    │  Django + DRF  (:8000)         │
                    │  WhiteNoise serves built SPA   │
                    │  ViewSets · serializers        │
                    └───┬───────────────────┬────────┘
                        │ ORM               │ .delay() enqueue
                        ▼                   ▼
              ┌───────────────┐    ┌──────────────────┐
              │ PostgreSQL    │    │ Redis            │◄──── broker/result/cache
              │ (:5489 host)  │    │ (:6389 host)     │
              └───────▲───────┘    └────────┬─────────┘
                      │                     │ consumes tasks
                      │ ORM                 ▼
                      │            ┌──────────────────┐
                      └────────────│ Celery worker    │
                                   │  LangChain ──► Gemini API
                                   │  Whisper (local CPU/GPU)
                                   │  PyMuPDF / python-docx
                                   └──────────────────┘
```

Only **PostgreSQL** and **Redis** are containerized (`docker-compose.yml`). Django, Celery, and the
Vite dev server are run as host processes. Host DB/Redis ports are non-standard (`5489`, `6389`) to
avoid clashing with other local projects.

## Directory Layout

```
fikr-flow/
  manage.py                      ← Django entry point — AT REPO ROOT, not in backend/
  pyproject.toml                 ← Poetry deps (source of truth)
  docker-compose.yml             ← postgres + redis ONLY
  .env / .env.example            ← config; .env read from repo root
  start.ps1                      ← Windows dev bootstrap (migrate + collectstatic + hints)
  backend/
    requirements.txt             ← secondary, hand-synced with pyproject
    config/
      settings/base.py           ← all real settings live here
      settings/development.py    ← dev overrides
      urls.py                    ← /api/v1/<app>/ includes
      celery.py                  ← Celery app
      wsgi.py
    apps/
      users/        ← custom User (role, hourly_rate, skills); AUTH_USER_MODEL='users.User'
      projects/     ← Project, ProjectMember, ProjectInvitation, sharing
      tasks/        ← Epic → Task → SubTask, TaskComment, Kanban board/move
      ai_analysis/  ← ProjectAnalysis + langchain_service, gemini_service, context_builder, tasks.py
      contracts/    ← Contract (Kyrgyzstan Civil Code compliant, Markdown)
      audio/        ← AudioFile (Whisper transcription → task extraction)
      documents/    ← ProjectDocument (PDF/DOCX/TXT → extracted_text + summary)
      chat/         ← ChatMessage (AI chat w/ windowed memory)
  frontend/
    src/
      pages/        ← LoginPage, Dashboard, Kanban, Analysis, …
      components/   ← Layout + shared UI
      api/          ← axios client.ts + one module per app
      store/        ← Zustand auth store
      types/        ← TypeScript interfaces (index.ts)
```

## Environment Variables

Read from the **root** `.env` by `backend/config/settings/base.py`. See `.env.example` for the template.

| Variable | Default | Description |
|---|---|---|
| `DEBUG` | `False` | Django debug flag. |
| `SECRET_KEY` | — (required) | Django secret. |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma list. |
| `DB_NAME` | `taskparser` | Postgres database name. |
| `DB_USER` | `taskparser` | Postgres user. |
| `DB_PASSWORD` | `taskparser_pass_2024` | Postgres password. |
| `DB_HOST` | `localhost` | Postgres host. |
| `DB_PORT` | `5489` | Host port mapped to container `5432`. |
| `REDIS_URL` | `redis://localhost:6379/0` | Django cache backend (use `:6389` locally). |
| `CELERY_BROKER_URL` | `redis://localhost:6379/1` | Celery broker. |
| `CELERY_RESULT_BACKEND` | `redis://localhost:6379/2` | Celery results. |
| `GEMINI_API_KEY` | `''` | Google AI Studio key (also used by LangChain). |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Model name — read from settings, never hardcode. |
| `WHISPER_MODEL` | `small` | `tiny\|base\|small\|medium\|large…` (downloads on first use). |
| `WHISPER_DEVICE` | `cpu` | `cpu` or `cuda`. |
| `JWT_ACCESS_TOKEN_LIFETIME_MINUTES` | `60` | Access token lifetime. |
| `JWT_REFRESH_TOKEN_LIFETIME_DAYS` | `7` | Refresh token lifetime. |
| `MEDIA_URL` / `MEDIA_ROOT` | `/media/` / `media` | Uploaded files. |
| `CORS_ALLOWED_ORIGINS` | `localhost:3000, localhost:5173` | Frontend origins. |

> Note: `.env` uses discrete `DB_*` keys — there is **no** `DATABASE_URL`. The `CELERY_BROKER_URL` /
> `CELERY_RESULT_BACKEND` settings default to DB 1/2; `.env.example` points them at the `6389` host port.

## Development Commands

Run from the repo root unless noted.

| Action | Command |
|---|---|
| Start DB + Redis | `docker compose up -d` |
| Install backend deps | `poetry install` (or `pip install -r backend/requirements.txt`) |
| Migrate | `python manage.py migrate` |
| Make migrations | `python manage.py makemigrations <app>` |
| Create admin | `python manage.py createsuperuser` |
| Run API | `python manage.py runserver` |
| Run Celery worker | `cd backend && celery -A config worker -l info` |
| Run frontend dev | `cd frontend && npm run dev` |
| Build frontend | `cd frontend && npm run build` |
| Lint frontend | `cd frontend && npm run lint` |
| Windows bootstrap | `./start.ps1` |

## Database Models (quick map)

Full field-level reference: `architecture/data-models.md`.

| Model | App | One-liner |
|---|---|---|
| `User` | users | Custom user; role, hourly_rate, skills; email login. |
| `Project` | projects | Root entity; spec, rates, language, budget; owns everything. |
| `ProjectMember` / `ProjectInvitation` | projects | Membership + sharing. |
| `Epic` / `Task` / `SubTask` / `TaskComment` | tasks | 3-level work hierarchy + comments. |
| `ProjectAnalysis` | ai_analysis | AI estimate: complexity, hours, price, team, timeline, risks. |
| `ProjectDocument` | documents | Uploaded doc → `extracted_text` + cached `summary`. |
| `AudioFile` | audio | Recording → transcript + extracted tasks. |
| `ChatMessage` | chat | AI chat history (windowed memory). |
| `Contract` | contracts | Generated Markdown contract; signing workflow. |
