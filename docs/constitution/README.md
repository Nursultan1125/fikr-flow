# TaskParser (fikr-flow) Constitution

The authoritative reference layer for AI agents and developers. It captures architecture, domain
specifics, and governance rules so future work doesn't repeat past mistakes or hallucinate behavior.

> The legacy `.cursor/rules/` files predate this constitution and contain **stale facts** (wrong Gemini
> model, wrong docker service list, a non-existent `DATABASE_URL`). When they disagree with this
> constitution or the code, the code wins, then this constitution. Treat `.cursor/rules/` as history.

## How to Use

- **`CLAUDE.md`** — entry point. Auto-loads core principles + tech stack and lists deep-dive references.
- **`.claude/rules/`** — short behavioral rules. Global ones load every session; path-scoped ones load
  when you touch matching files.
- **`docs/constitution/`** — deep-dive reference. Consult when working in a specific area.

## Table of Contents

### Core
| File | Description |
|------|-------------|
| `core-principles.md` | The 8 non-negotiable principles governing all work |

### Architecture
| File | Description |
|------|-------------|
| `architecture/tech-stack.md` | Stack, process map, directory layout, env vars, dev commands, model map |
| `architecture/ai-pipeline.md` | LangChain/Gemini/Whisper flow, context builder, concrete gotchas |
| `architecture/data-models.md` | Every model's fields, enums, and relationships |

### Governance
| File | Description |
|------|-------------|
| `governance/git-workflow.md` | Branch naming, commit format, PR checklist, force-push policy |
| `governance/trace-instructions.md` | Trace file spec |

## Behavioral Rules (`.claude/rules/`)
| File | Scope | Description |
|------|-------|-------------|
| `forbidden.md` | always | Universal never-do rules |
| `git.md` | always | Branch & commit constraints |
| `linting.md` | always | What checks exist (frontend eslint/tsc; no Python linter) |
| `backend.md` | `backend/**/*.py` | Django models, ViewSets, Celery, migrations |
| `frontend.md` | `frontend/src/**` | React/TS API layer, types, async polling, RU UI |
| `ai.md` | `ai_analysis/**`, `chat/**` | LangChain-first, context, ChatPromptTemplate trap |

## Traces

Implementation logs live in `docs/traces/` — one per feature branch, never deleted.
