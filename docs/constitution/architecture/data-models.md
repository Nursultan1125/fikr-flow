# Data Models Reference

Field-level reference for fast lookup. Every model uses a UUID PK and `created_at`/`updated_at`. Keep
this file in sync with `models.py`, serializers, and `frontend/src/types/index.ts` (see the new-field
checklist in `core-principles.md` / `.claude/rules/backend.md`).

## Project (`apps.projects`)

```python
Project:
  id: UUID
  owner: FK(User)
  name, description, technical_spec: str
  status: draft|active|in_progress|on_hold|completed|cancelled
  priority: low|medium|high|critical
  preferred_language: ru|en          # drives AI response + UI language
  developer_rate: Decimal            # default hourly rate (USD)
  hourly_rates_by_role: JSONField    # {"backend": 50, "frontend": 40, ...}
  tech_stack: JSONField[]
  budget_min, budget_max: Decimal
  currency: str (default USD)
  is_partially_implemented: bool     # existing codebase → estimate remaining work
  # Relations: .epics .tasks .audio_files .documents .chat_messages .analyses .contracts
```

Membership & sharing: `ProjectMember` (FK project, FK user, role) and `ProjectInvitation`. Access
control everywhere: `Q(owner=user) | Q(members__user=user)`.

## Task hierarchy (`apps.tasks`)

```
Epic (project FK)
  └── Task (project FK, epic FK nullable)
        ├── SubTask (task FK)
        └── TaskComment (task FK)
```

```python
Task:
  task_type: feature|bug|improvement|research|design|devops|documentation
  status: backlog|todo|in_progress|review|testing|done|blocked
  priority: low|medium|high|critical
  estimated_hours: Decimal
  complexity_score: int (1-10)
  included_in_estimate: bool   # toggle in/out of estimate without deleting
  required_stack: JSONField[]
  required_role: str
```

`included_in_estimate` is what the context builder filters on — flipping it changes AI estimates
without removing the task from the board.

## ProjectDocument (`apps.documents`)

```python
ProjectDocument:
  id: UUID
  project: FK
  uploaded_by: FK(User)
  file: FileField (upload_to='documents/')
  original_filename: str
  document_type: pdf|docx|doc|txt|other
  processing_status: uploaded|processing|completed|failed
  extracted_text: TextField        # raw text from PyMuPDF / python-docx
  summary: TextField               # LangChain MapReduce summary — PERMANENT cache, zero re-cost
  page_count, word_count: int
  title, description, error_message: str
```

`summary` is the token-saving anchor — once set, reuse it; never re-summarize.

## AudioFile (`apps.audio`)

```python
AudioFile:
  id: UUID
  project: FK
  file: FileField (upload_to='audio/')
  original_filename, meeting_title: str
  processing_status: uploaded|processing|transcribed|extracting|completed|failed
  transcription_engine: whisper|gemini
  transcript: TextField            # full transcript
  transcript_segments: JSONField   # [{start, end, text}, ...] for the audio player
  detected_language, whisper_model: str
  duration_seconds: float
  extracted_tasks_data: JSONField  # raw Gemini task-extraction result
```

## ProjectAnalysis (`apps.ai_analysis`)

```python
ProjectAnalysis:
  id: UUID
  project: FK
  status: pending|processing|completed|failed
  overall_complexity: int (1-10)
  complexity_breakdown: JSONField  # {frontend, backend, database, devops, integrations}
  total_hours_min, total_hours_max: Decimal
  hours_breakdown: JSONField       # {planning, design, frontend, backend, testing, deployment}
  team_composition: JSONField      # [{role, count, seniority, hours, rate_per_hour}]
  recommended_stack: JSONField[]
  price_min, price_max: Decimal
  price_breakdown: JSONField
  timeline_days_min, timeline_days_max: int
  timeline_breakdown: JSONField
  suggested_milestones: JSONField  # [{title, week, deliverables[]}]
  risks: JSONField                 # [{level, description, mitigation}]
  recommendations: JSONField[]
  executive_summary: TextField     # added in migration 0003
```

The latest **completed** analysis is folded back into the AI context builder.

## ChatMessage (`apps.chat`)

```python
ChatMessage:
  id: UUID
  project: FK
  user: FK(User)
  role: user|assistant|system
  content: TextField
  tokens_used: int
  # Ordering: created_at ASC
```

In-memory `ConversationBufferWindowMemory(k=10)` keeps only the last 10 turns per project; the full
history persists in this table.

## Contract (`apps.contracts`)

```python
Contract:
  id: UUID
  project: FK
  client_name, developer_name: str
  content: TextField (Markdown)    # Kyrgyzstan Civil Code compliant — domain requirement
  status: pending|draft|signed|expired
  signed_at: DateTime
  signature: TextField
```

## User (`apps.users`)

Custom model (`AUTH_USER_MODEL = 'users.User'`); login by **email** (Djoser `LOGIN_FIELD='email'`).
Carries `role` (Admin/PM/Developer/Designer/QA/Client/Viewer), `hourly_rate`, and `skills`.

## Relationship summary

```
User ──< Project (owner)
       └── ProjectMember ──> User

Project ──< Epic ──< Task ──< SubTask
        ──< Task (epic nullable)        ──< TaskComment
        ──< ProjectDocument
        ──< AudioFile
        ──< ProjectAnalysis
        ──< ChatMessage
        ──< Contract
```
