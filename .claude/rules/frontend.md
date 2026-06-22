---
paths:
  - "frontend/src/**"
---

# React / TypeScript Frontend Conventions

Stack: React 18 + Vite + TypeScript (strict) + TailwindCSS. Functional components + hooks only.

## API layer

- All HTTP goes through `apiClient` in `frontend/src/api/client.ts` (axios instance with JWT
  interceptors + auto token refresh). Never use `fetch` directly.
- One module per Django app under `frontend/src/api/` (`projects.ts`, `tasks.ts`, `analysis.ts`,
  `audio.ts`, `documents.ts`, `chat.ts`, `contracts.ts`). Export an object of functions.
- The client interceptor already shows an error toast — don't double-toast in `catch`.

## Types

All shared interfaces live in `frontend/src/types/index.ts`. When you add or change a backend model,
update its interface here first, mirroring the serializer fields and enum string unions exactly.

## Async / Celery-backed actions

Analysis, transcription, and document processing are async. After kicking one off, poll status every
~3s and clear the interval when status leaves `processing`:

```tsx
useEffect(() => {
  if (status !== 'processing') return
  const id = setInterval(async () => {
    const { data } = await analysisApi.getStatus(analysisId)
    if (data.status !== 'processing') { clearInterval(id); setAnalysis(data) }
  }, 3000)
  return () => clearInterval(id)
}, [status])
```

## UI text language

All user-facing text (labels, buttons, toasts) is **Russian** by default — it is the project's primary
language. Use English only for technical identifiers (status values, keys). Status badges use the
Tailwind color map keyed by the status string.

## Routing

Routes are defined in `frontend/src/App.tsx`; private routes sit behind an auth guard. Project
sub-pages follow `/projects/:id/<sub-page>`.

## Before committing

`npm run lint` (zero warnings) and `npm run build` (strict `tsc`) must both pass.
