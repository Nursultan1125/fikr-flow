# Git Workflow (detailed)

Short version: `.claude/rules/git.md`. This file expands it.

- **Remote:** `git@github.com:Nursultan1125/fikr-flow.git`
- **Default & protected branch:** `main` (the only long-lived branch).

## Branch Naming

```
feature/{short_slug}     feature/contract-pdf-export
fix/{short_slug}         fix/audio-stuck-in-extracting
chore/{short_slug}       chore/bump-langchain
```

Use a short, hyphenated slug describing the change, not a ticket number.

## Commit Messages

- First line: imperative verb, under 72 chars, no trailing period.
- Optional body after a blank line explaining *why* (the diff already shows *what*).

```
Add async contract PDF export

Generation can take ~15s for long contracts, so it runs in a Celery
task and the frontend polls /contracts/{id}/status/. Keeps the request
cycle fast and consistent with the analysis/audio flows.
```

## Before Opening a PR

1. `cd frontend && npm run lint && npm run build` if you touched `frontend/src/`.
2. `python manage.py makemigrations --check --dry-run` and `python manage.py check` if you touched
   backend Python (there is no Python linter to run — see `.claude/rules/linting.md`).
3. Confirm no `.env`, `media/`, `frontend_build/`, or model files are staged.
4. Confirm the matching trace file in `docs/traces/` is updated and committed with the code.
5. Update affected constitution docs / TypeScript interfaces in the same PR.

## Protected Branches & Force-Push Policy

- `main` is protected. Never force-push to it.
- Always ask the user before committing or pushing anything.
- Land work via PR into `main`; don't commit feature work directly to `main`.
