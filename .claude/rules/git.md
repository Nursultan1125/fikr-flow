# Git Workflow

Remote: `git@github.com:Nursultan1125/fikr-flow.git`. Default + protected branch: `main`.

## Branch Naming

```
feature/{short_slug}    # e.g. feature/contract-export
fix/{short_slug}        # e.g. fix/audio-status-stuck
```

## Commit Messages

Start with a verb, keep the first line under 72 characters. Body optional, explains *why*.

## Constraints

- Always ask for user confirmation before committing or pushing.
- Never force-push to `main`.
- Do not commit `.env`, `media/`, `frontend_build/`, or Whisper model downloads.

See `docs/constitution/governance/git-workflow.md` for examples and the PR checklist.
