# TaskParser — AI-Powered Project Estimator

A full-stack application that analyzes project specifications (TZ) or meeting recordings and produces detailed estimates: complexity, timeline, budget, team composition, and auto-generates contracts.

## Features

| # | Feature |
|---|---------|
| 1 | **AI Complexity Analysis** — scores each task 1–10, explains complexity |
| 2 | **Time Estimation** — min/max hours breakdown by category |
| 3 | **Team Recommendation** — roles, seniority levels, counts |
| 4 | **Budget Estimation** — min/max price with breakdown |
| 5 | **Timeline & Milestones** — days + suggested milestone schedule |
| 6 | **Contract Generation** — professional Markdown contract via Gemini AI |
| 7 | **Partial Projects** — supports existing codebases, calculates remaining work |
| 8 | **Audio Transcription** — upload meeting recordings → auto-extract tasks |
| 9 | **Epics / Tasks / Subtasks** — full 3-level hierarchy |
| 10 | **User Roles** — Admin, PM, Developer, Designer, QA, Client, Viewer |
| 11 | **Project Sharing** — public share links with unique tokens |
| 12 | **Kanban Board** — drag & drop task management |
| 13 | **Charts** — Radar, Bar, Area, Pie charts for analysis visualization |

## Tech Stack

### Backend
- **Django 6** + **Django REST Framework**
- **django-environ** for config/secrets management
- **PostgreSQL** (via Docker)
- **Redis** (via Docker) + **Celery** for background tasks
- **Google Gemini API** for AI analysis, transcription, contracts
- **JWT Authentication** (djangorestframework-simplejwt)

### Frontend
- **React 18** + **TypeScript** + **Vite**
- **TailwindCSS** — dark glassmorphism UI
- **Framer Motion** — smooth animations
- **Recharts** — beautiful data charts
- **@hello-pangea/dnd** — drag & drop Kanban
- **TanStack Query** — server state management
- **Zustand** — client state
- **React Markdown** — contract rendering

## Quick Start

### 1. Prerequisites
- Python 3.12+
- Node.js 18+
- Docker Desktop (for DB)

### 2. Setup Backend

```bash
cd backend

# Create & activate virtual environment
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1   # Windows PowerShell
# source .venv/bin/activate   # Linux/Mac

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env and set your GEMINI_API_KEY
```

### 3. Configure `.env`

```env
DEBUG=True
SECRET_KEY=your-secret-key-here
GEMINI_API_KEY=your-gemini-api-key   # Get from https://makersuite.google.com/
```

### 4. Start Docker Services

```bash
# From project root
docker compose up -d
```

### 5. Run Migrations & Create Admin

```bash
cd backend
python manage.py migrate
python manage.py createsuperuser
```

### 6. Start All Services

**Terminal 1 — Django API:**
```bash
cd backend
python manage.py runserver
```

**Terminal 2 — Celery Worker:**
```bash
cd backend
celery -A config worker -l info
```

**Terminal 3 — React Frontend:**
```bash
cd frontend
npm run dev
```

### 7. Access

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| Django API | http://localhost:8000/api/v1/ |
| Admin Panel | http://localhost:8000/admin/ |
| API Docs (Swagger) | http://localhost:8000/api/docs/ |

## Project Structure

```
task_parser/
├── docker-compose.yml          # PostgreSQL + Redis
├── backend/
│   ├── .env                    # Environment config (git-ignored)
│   ├── .env.example            # Config template
│   ├── requirements.txt
│   ├── manage.py
│   ├── config/
│   │   ├── settings/
│   │   │   ├── base.py         # Shared settings
│   │   │   └── development.py  # Dev overrides
│   │   ├── urls.py
│   │   └── celery.py
│   └── apps/
│       ├── users/              # Auth, user profiles, roles
│       ├── projects/           # Projects, members, sharing
│       ├── tasks/              # Epics, Tasks, SubTasks, Comments
│       ├── ai_analysis/        # Gemini AI integration + analysis models
│       ├── contracts/          # Contract generation & signing
│       └── audio/              # Meeting recording upload & transcription
└── frontend/
    └── src/
        ├── pages/              # LoginPage, Dashboard, Kanban, Analysis, etc.
        ├── components/         # Layout, shared UI components
        ├── api/                # Axios API clients
        ├── store/              # Zustand auth store
        └── types/              # TypeScript interfaces
```

## API Endpoints

```
POST /api/v1/auth/register/           Register new user
POST /api/v1/auth/token/              Login (get JWT)
POST /api/v1/auth/token/refresh/      Refresh token

GET/POST /api/v1/projects/            List/create projects
GET/PATCH /api/v1/projects/{id}/      Project detail/update
POST /api/v1/projects/{id}/members/add/   Add member
GET /api/v1/projects/{id}/share/      Get share link
GET /api/v1/projects/{id}/stats/      Project statistics

GET/POST /api/v1/tasks/epics/         Epics
GET/POST /api/v1/tasks/               Tasks
GET /api/v1/tasks/board/?project=ID   Kanban board data
POST /api/v1/tasks/{id}/move/         Move task (change status)

POST /api/v1/analysis/run/            Trigger AI analysis (async)
GET /api/v1/analysis/                 List analyses
GET /api/v1/analysis/{id}/status/     Check analysis status

POST /api/v1/audio/                   Upload audio file
POST /api/v1/audio/{id}/reprocess/    Reprocess audio

POST /api/v1/contracts/               Generate contract (async)
PATCH /api/v1/contracts/{id}/edit/    Edit contract content
POST /api/v1/contracts/{id}/sign/client/     Sign as client
POST /api/v1/contracts/{id}/sign/developer/  Sign as developer
```

## Getting a Gemini API Key

1. Go to [https://makersuite.google.com/app/apikey](https://makersuite.google.com/app/apikey)
2. Click "Create API Key"
3. Add it to `backend/.env` as `GEMINI_API_KEY=your-key`

## Workflow Example

1. **Create a project** → paste your technical specification (TZ)
2. **Run AI Analysis** → Gemini analyzes complexity, estimates hours, budget, team
3. **Review results** → charts show breakdown by category
4. **Epics & Tasks auto-created** → from AI analysis in the Kanban board
5. **Generate Contract** → AI creates a professional contract from analysis data
6. **Upload meeting audio** → Gemini transcribes and extracts action items as tasks
7. **Invite team members** → add developers, designers, PMs with specific roles
8. **Share project** → generate a public share link for clients
