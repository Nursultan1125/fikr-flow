# Trace File Instructions

Trace files are session-specific implementation logs. They capture the goal, plan, decisions,
changes, and blockers for every implementation task.

## When to Create a Trace

Create a trace file **before writing any code** for an implementation task. If the task produces
a commit, it needs a trace. Do NOT create traces for Q&A, code review, or docs-only changes.

One trace per feature branch. Search `docs/traces/` before creating — update an existing one if found.

When updating: revise, don't append. The git diff is the source of truth.

## Filename Format

```
docs/traces/{YYYY-MM-DD}_{short_task_slug}.md
```

## Required Sections

```markdown
# Trace: {task title}

**Date:** YYYY-MM-DD

## Goal
One sentence — what this task accomplishes.

## Plan
Numbered steps decided before implementation starts.

## Decisions
Timestamped entries for non-obvious choices.
Format: `{YYYY-MM-DD} — {decision and reason}`

## Changes
Flat list of files modified or created, with a note on why.

## Blockers / Gotchas
Unexpected obstacles. If a gotcha would waste future time, promote it to the relevant
constitution file.
```

## Lifecycle

1. **Create** before implementation — fill in Goal and Plan.
2. **Update** during implementation — add Decisions, Changes, Blockers as they happen.
3. **Close** after implementation — review for completeness, commit with the code.

Traces are **never deleted** — they form the project's implementation history.
