# 07 — Frontend

**Цель:** UI запуска мультиагентной генерации, гранулярный прогресс-бар, дерево подзадач, экспорт промта.
**Зависит от:** `06` (API). **Файлы:** `frontend/src/{types/index.ts, api/analysis.ts, pages/...}`.
**Стек:** React 18 + Vite + TS strict + Tailwind + TanStack Query (server) + Zustand (auth). UI по умолчанию — RU.

## 7.1 Типы (`frontend/src/types/index.ts`)

```typescript
export interface TaskGenerationJob {
  id: string
  project: string
  status: 'queued' | 'planning' | 'generating' | 'finalizing'
        | 'completed' | 'completed_with_warnings' | 'failed' | 'cancelled'
  depth: number
  current_phase: string
  total_nodes: number
  completed_nodes: number
  failed_nodes: number
  progress_percent: number
  error_message: string
  created_at: string
  updated_at: string
  // detail:
  plan?: Record<string, unknown>
  critical_points?: string[]
}

// расширить существующий SubTask:
export interface SubTask {
  // ...существующие поля...
  parent: string | null
  depth: number
  is_leaf: boolean
  complexity_score: number
  agent_prompt: string
  children?: SubTask[]
}

// расширить Task:
//   agent_prompt: string
//   agent_prompt_status: 'idle' | 'processing' | 'completed' | 'failed'
```

## 7.2 API-модуль (`frontend/src/api/analysis.ts`)

```typescript
export const generationApi = {
  run: (projectId: string, opts: { depth: number; orchestrator_tier?: string; worker_tier?: string }) =>
    apiClient.post<TaskGenerationJob>('/analysis/generation/run/', { project_id: projectId, ...opts }),
  status: (jobId: string) =>
    apiClient.get<TaskGenerationJob>(`/analysis/generation/${jobId}/status/`),
  get: (jobId: string) =>
    apiClient.get<TaskGenerationJob>(`/analysis/generation/${jobId}/`),
  cancel: (jobId: string) =>
    apiClient.post(`/analysis/generation/${jobId}/cancel/`),
}
```
> Путь сверить с `06` (префикс include). JWT и тосты ошибок уже навешаны в `api/client.ts` — не дублировать.

## 7.3 UI запуска

На странице анализа/Kanban — кнопка **«Сгенерировать задачи (мультиагент)»** с:
- селектором **глубины** 3–10 (slider/select);
- (опц.) выбором тиров моделей (orchestrator/worker) — можно скрыть за «расширенными настройками».

`useMutation(() => generationApi.run(projectId, {depth}))` → по успеху сохранить `jobId` и начать поллинг.

## 7.4 Прогресс-бар (поллинг — паттерн уже есть в `AnalysisPage`/`AudioPage`)

```typescript
const { data } = useQuery({
  queryKey: ['generation', jobId],
  queryFn: () => generationApi.status(jobId!),
  enabled: !!jobId,
  refetchInterval: (q) => {
    const s = (q.state.data as any)?.data?.status
    const done = ['completed', 'completed_with_warnings', 'failed', 'cancelled']
    return done.includes(s) ? false : 2000   // поллим, пока не финал
  },
})
```
Рендер: горизонтальный бар по `progress_percent` (Tailwind-паттерн из `AudioPage.tsx`, ~line 116), подпись
`current_phase` + `completed_nodes/total_nodes`. По завершении —
`queryClient.invalidateQueries({ queryKey: ['board', projectId] })`, чтобы доска подтянула новое дерево; при
`failed` — показать `error_message`; при `completed_with_warnings` — бейдж «частично, failed_nodes=N».
Кнопка **«Отмена»** → `generationApi.cancel(jobId)`.

## 7.5 Дерево подзадач + экспорт промта

- Рекурсивный компонент рендера `SubTask.children` (или сборка дерева из плоского списка по `parent` — согласно
  выбору в `06`) в детали задачи.
- Кнопка **«Экспорт промта»** у листового узла: copy в буфер и/или download `.md`/`.txt` с `agent_prompt`.
  (Можно общий список «все промты проекта» для пакетной передачи агентам.)

## Критерии готовности

- [ ] Кнопка запускает джоб, бар двигается от 0 к 100 и не превышает 100%.
- [ ] Финальные статусы обрабатываются (completed / with_warnings / failed / cancelled).
- [ ] Дерево подзадач рендерится; «Экспорт промта» отдаёт `agent_prompt`.
- [ ] `cd frontend && npm run lint && npm run build` — без ошибок (strict, zero-warnings).

## Подводные камни

- TS strict: новые поля типизировать полностью; не `any` без необходимости.
- `refetchInterval` callback читает `q.state.data` — структура `{data: {...}}` из axios; следовать существующим
  страницам.
- Не превышать 100% в UI — `progress_percent` уже клампится бэком, но проверить отображение при `total_nodes=0`.
