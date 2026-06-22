# Linting & Checks

**Reality check:** no Python linter/formatter/type-checker is configured in this repo (there is no
ruff, black, flake8, isort, or mypy config). Do **not** invent or run one. If the user wants Python
linting set up, treat that as a separate, explicit task.

## What IS configured

Frontend only:

```bash
cd frontend
npm run lint     # eslint . --ext ts,tsx --max-warnings 0  (zero-warning policy)
npm run build    # tsc && vite build  — tsc runs in strict mode, fails on type errors
```

Run both before committing any change under `frontend/src/`.

## Backend checks before committing Python

There is no linter, so the bar is:

```bash
python manage.py makemigrations --check --dry-run   # no un-generated migrations
python manage.py check                              # Django system checks
```

After adding/altering a model field, you MUST generate the migration:
`python manage.py makemigrations <app>` (run from repo root).

## Code hygiene (no tooling enforces these — follow them anyway)

- No `print()` in production code — use the module `logger` (`logging.getLogger(__name__)`).
- No inline suppressions (`# noqa`, `// eslint-disable`) without a comment explaining why.
