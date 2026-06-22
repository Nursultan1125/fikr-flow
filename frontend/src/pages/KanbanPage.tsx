import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { useState, useEffect } from 'react'
import {
  Plus, X, Clock, Flame, ChevronDown,
  Tag, Users, Calendar, CheckSquare,
  Trash2, Sparkles, FileText, Loader2,
} from 'lucide-react'
import { tasksApi } from '../api/tasks'
import { projectsApi } from '../api/projects'
import type { Task, TaskPriority, TaskStatus, TaskType, SubTask } from '../types'
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd'
import toast from 'react-hot-toast'
import { clsx } from 'clsx'
import ReactMarkdown from 'react-markdown'

const COLUMNS: { id: TaskStatus; label: string; color: string }[] = [
  { id: 'backlog', label: 'Backlog', color: '#64748b' },
  { id: 'todo', label: 'To Do', color: '#6366f1' },
  { id: 'in_progress', label: 'In Progress', color: '#f59e0b' },
  { id: 'review', label: 'Review', color: '#8b5cf6' },
  { id: 'testing', label: 'Testing', color: '#06b6d4' },
  { id: 'done', label: 'Done', color: '#10b981' },
]

const priorityColors: Record<string, string> = {
  low: '#64748b', medium: '#f59e0b', high: '#f97316', critical: '#ef4444',
}

function TaskCard({ task, index, onOpen }: { task: Task; index: number; onOpen: (t: Task) => void }) {
  return (
    <Draggable draggableId={task.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className={clsx(
            'glass-card p-3 mb-2 cursor-grab active:cursor-grabbing transition-shadow group',
            snapshot.isDragging && 'shadow-glow ring-1 ring-brand-500/50'
          )}
        >
          <div className="flex items-start justify-between gap-2 mb-2">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onOpen(task) }}
              className="text-sm font-medium text-slate-200 leading-snug line-clamp-2 text-left hover:text-brand-300 transition-colors"
            >
              {task.title}
            </button>
            <div className="w-2 h-2 rounded-full flex-shrink-0 mt-1.5"
              style={{ backgroundColor: priorityColors[task.priority] || '#64748b' }} />
          </div>

          {task.required_stack.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-2">
              {task.required_stack.slice(0, 2).map((t) => (
                <span key={t} className="text-xs px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">{t}</span>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between mt-2">
            <div className="flex items-center gap-1 text-xs text-slate-500">
              <Clock size={11} />
              <span>{task.estimated_hours}h</span>
            </div>
            <div className="flex items-center gap-2">
              {task.complexity_score >= 8 && <Flame size={12} className="text-red-400" />}
              {task.subtasks_count > 0 && (
                <span className="text-xs text-slate-500">
                  {task.completed_subtasks_count}/{task.subtasks_count}
                </span>
              )}
              {task.assigned_to && (
                <div className="w-5 h-5 rounded-full bg-brand-600 flex items-center justify-center text-xs font-bold text-white">
                  {task.assigned_to.full_name?.charAt(0) || 'U'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Draggable>
  )
}

/* ── Task Detail Modal ─────────────────────────────────────────────────────── */
function TaskDetailModal({ taskId, projectId, onClose }: {
  taskId: string; projectId: string; onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [showTechSpec, setShowTechSpec] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => tasksApi.get(taskId),
    // Poll every 3s while description is generating
    refetchInterval: (query) => {
      const t = (query.state.data as any)?.data as Task | undefined
      return t?.description_status === 'processing' ? 3000 : false
    },
  })
  const task: Task | undefined = (data as any)?.data

  // Auto-open spec panel once generation completes
  useEffect(() => {
    if (task?.description_status === 'completed' && task.technical_description) {
      setShowTechSpec(true)
    }
  }, [task?.description_status])

  const updateMutation = useMutation({
    mutationFn: (payload: Partial<Task>) => tasksApi.update(taskId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['task', taskId] })
      queryClient.invalidateQueries({ queryKey: ['board', projectId] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => tasksApi.delete(taskId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['board', projectId] })
      toast.success('Задача удалена')
      onClose()
    },
  })

  const generateDescMutation = useMutation({
    mutationFn: () => tasksApi.generateDescription(taskId),
    onSuccess: () => {
      toast.success('Генерация описания запущена (3 LLM-запроса)…')
      queryClient.invalidateQueries({ queryKey: ['task', taskId] })
    },
    onError: () => toast.error('Не удалось запустить генерацию'),
  })

  const subtaskMutation = useMutation({
    mutationFn: ({ done, id }: { done: boolean; id: string }) =>
      tasksApi.updateSubTask(id, { status: done ? 'done' : 'todo' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['task', taskId] }),
  })

  if (isLoading || !task) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
        <div className="glass-card p-10 flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-brand-500/30 border-t-brand-500 rounded-full animate-spin" />
          <span className="text-slate-400 text-sm">Loading…</span>
        </div>
      </div>
    )
  }

  const statusOptions: TaskStatus[] = ['backlog', 'todo', 'in_progress', 'review', 'testing', 'done']
  const subtasks: SubTask[] = task.subtasks || []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="glass-card w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-slate-800 gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-2.5 h-2.5 rounded-full mt-1.5 flex-shrink-0"
              style={{ backgroundColor: priorityColors[task.priority] || '#64748b' }} />
            <h2 className="text-base font-bold text-slate-100 leading-snug">{task.title}</h2>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {/* AI Description button */}
            {task.description_status === 'processing' ? (
              <div className="flex items-center gap-1.5 text-xs text-brand-400 px-3 py-1.5 rounded-lg bg-brand-900/30 border border-brand-700/30">
                <Loader2 size={12} className="animate-spin" />
                Генерация…
              </div>
            ) : task.description_status === 'completed' ? (
              <button
                onClick={() => setShowTechSpec((v) => !v)}
                className={clsx(
                  'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors',
                  showTechSpec
                    ? 'bg-brand-600/20 text-brand-300 border-brand-600/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200',
                )}
              >
                <FileText size={12} />
                {showTechSpec ? 'Скрыть спецификацию' : 'Тех. спецификация'}
              </button>
            ) : (
              <button
                onClick={() => generateDescMutation.mutate()}
                disabled={generateDescMutation.isPending}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-brand-600/20 text-brand-300 border border-brand-600/40 hover:bg-brand-600/30 transition-colors disabled:opacity-50"
              >
                <Sparkles size={12} />
                AI описание
              </button>
            )}
            <button
              onClick={() => { if (confirm('Удалить задачу?')) deleteMutation.mutate() }}
              className="p-1.5 text-slate-600 hover:text-red-400 transition-colors"
            >
              <Trash2 size={15} />
            </button>
            <button onClick={onClose} className="btn-ghost p-1.5"><X size={16} /></button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Meta row */}
          <div className="flex flex-wrap gap-2">
            {/* Status */}
            <div className="relative group/sel">
              <select
                className="input-field text-xs py-1.5 px-3 pr-7 appearance-none"
                value={task.status}
                onChange={(e) => updateMutation.mutate({ status: e.target.value as TaskStatus })}
              >
                {statusOptions.map((s) => (
                  <option key={s} value={s}>{s.replace('_', ' ')}</option>
                ))}
              </select>
              <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500" />
            </div>
            {/* Priority badge */}
            <span className="text-xs px-2.5 py-1 rounded-lg border capitalize"
              style={{
                color: priorityColors[task.priority],
                borderColor: `${priorityColors[task.priority]}40`,
                backgroundColor: `${priorityColors[task.priority]}15`,
              }}>
              {task.priority}
            </span>
            {/* Type */}
            <span className="badge bg-slate-800 text-slate-400 text-xs capitalize">
              {task.task_type.replace('_', ' ')}
            </span>
            {/* Hours */}
            <span className="badge bg-slate-800 text-slate-400 text-xs flex items-center gap-1">
              <Clock size={10} /> {task.estimated_hours}h
            </span>
            {task.complexity_score > 0 && (
              <span className="badge bg-slate-800 text-slate-400 text-xs flex items-center gap-1">
                <Flame size={10} /> complexity {task.complexity_score}
              </span>
            )}
          </div>

          {/* Description */}
          {task.description ? (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Описание</p>
              <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap bg-surface-900/50 rounded-xl p-4">
                {task.description}
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-600 italic">Описание не указано.</p>
          )}

          {/* AI Technical Specification */}
          {task.description_status === 'processing' && (
            <div className="rounded-xl border border-brand-700/30 bg-brand-900/10 p-4 flex items-center gap-3">
              <Loader2 size={16} className="animate-spin text-brand-400 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-brand-300">Генерация технической спецификации…</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  3 последовательных запроса к LLM: бизнес-анализ → тех. дизайн → план реализации
                </p>
              </div>
            </div>
          )}

          {task.description_status === 'failed' && (
            <div className="rounded-xl border border-red-700/30 bg-red-900/10 p-3 flex items-center justify-between gap-3">
              <p className="text-xs text-red-400">Генерация не удалась.</p>
              <button
                onClick={() => generateDescMutation.mutate()}
                className="text-xs text-red-300 hover:text-red-200 underline"
              >
                Повторить
              </button>
            </div>
          )}

          {showTechSpec && task.technical_description && (
            <div className="rounded-xl border border-brand-700/20 bg-brand-950/20 overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-2.5 border-b border-brand-700/20 bg-brand-900/20">
                <Sparkles size={13} className="text-brand-400" />
                <span className="text-xs font-semibold text-brand-300 uppercase tracking-wider">
                  AI Техническая спецификация
                </span>
                <button
                  onClick={() => generateDescMutation.mutate()}
                  disabled={generateDescMutation.isPending}
                  className="ml-auto text-xs text-slate-500 hover:text-slate-300 transition-colors disabled:opacity-40"
                >
                  ↺ Перегенерировать
                </button>
              </div>
              <div className="p-4 prose prose-invert prose-sm max-w-none
                prose-headings:text-slate-200 prose-headings:font-semibold
                prose-h1:text-base prose-h2:text-sm prose-h3:text-xs prose-h3:uppercase prose-h3:tracking-wider prose-h3:text-brand-300
                prose-p:text-slate-300 prose-p:leading-relaxed
                prose-li:text-slate-300 prose-strong:text-slate-200
                prose-blockquote:border-brand-500/40 prose-blockquote:text-slate-400
                prose-table:text-xs prose-th:text-slate-300 prose-td:text-slate-400
                prose-code:text-brand-300 prose-code:bg-brand-900/30 prose-code:px-1 prose-code:rounded
                prose-hr:border-slate-700">
                <ReactMarkdown>{task.technical_description}</ReactMarkdown>
              </div>
            </div>
          )}

          {/* Assignee */}
          {task.assigned_to && (
            <div className="flex items-center gap-2">
              <Users size={13} className="text-slate-500" />
              <span className="text-sm text-slate-400">
                Assigned to <span className="text-slate-200 font-medium">{task.assigned_to.full_name || task.assigned_to.email}</span>
              </span>
            </div>
          )}

          {/* Stack */}
          {task.required_stack.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Tag size={11} /> Required Stack
              </p>
              <div className="flex flex-wrap gap-1.5">
                {task.required_stack.map((t) => (
                  <span key={t} className="badge bg-brand-900/30 text-brand-300 border border-brand-700/30 text-xs">{t}</span>
                ))}
              </div>
            </div>
          )}

          {/* Dates */}
          {(task.start_date || task.due_date) && (
            <div className="flex gap-4 text-xs text-slate-400">
              <Calendar size={12} className="mt-0.5 text-slate-500" />
              {task.start_date && <span>Start: {task.start_date}</span>}
              {task.due_date && <span>Due: {task.due_date}</span>}
            </div>
          )}

          {/* Subtasks */}
          {subtasks.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <CheckSquare size={11} /> Subtasks ({subtasks.filter(s => s.status === 'done').length}/{subtasks.length})
              </p>
              <div className="space-y-1.5">
                {subtasks.map((st) => (
                  <button
                    key={st.id}
                    onClick={() => subtaskMutation.mutate({ id: st.id, done: st.status !== 'done' })}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-surface-800 transition-colors text-left"
                  >
                    <div className={clsx(
                      'w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors',
                      st.status === 'done'
                        ? 'border-emerald-500 bg-emerald-500/20'
                        : 'border-slate-600',
                    )}>
                      {st.status === 'done' && <div className="w-2 h-2 rounded-sm bg-emerald-400" />}
                    </div>
                    <span className={clsx(
                      'text-sm transition-colors',
                      st.status === 'done' ? 'line-through text-slate-600' : 'text-slate-300',
                    )}>
                      {st.title}
                    </span>
                    {st.estimated_hours > 0 && (
                      <span className="text-xs text-slate-600 ml-auto">{st.estimated_hours}h</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Tags */}
          {task.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {task.tags.map((tag) => (
                <span key={tag} className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">#{tag}</span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function AddTaskModal({ projectId, defaultStatus, onClose }: {
  projectId: string; defaultStatus: TaskStatus; onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState({
    title: '', description: '', priority: 'medium' as TaskPriority, task_type: 'feature' as TaskType,
    estimated_hours: 1, status: defaultStatus,
  })

  const mutation = useMutation({
    mutationFn: (data: Partial<Task>) => tasksApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['board', projectId] })
      toast.success('Task created!')
      onClose()
    },
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
        className="glass-card p-6 w-full max-w-md">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-100">Add Task</h3>
          <button onClick={onClose} className="btn-ghost p-1.5"><X size={16} /></button>
        </div>

        <div className="space-y-3">
          <input className="input-field" placeholder="Task title *"
            value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          <textarea className="input-field h-20 resize-none" placeholder="Description (optional)"
            value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />

          <div className="grid grid-cols-2 gap-2">
            <select className="input-field text-sm" value={form.priority}
              onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as TaskPriority }))}>
              {['low', 'medium', 'high', 'critical'].map((p) => (
                <option key={p} value={p} className="capitalize">{p}</option>
              ))}
            </select>
            <select className="input-field text-sm" value={form.task_type}
              onChange={(e) => setForm((f) => ({ ...f, task_type: e.target.value as TaskType }))}>
              {['feature', 'bug', 'improvement', 'research', 'design', 'devops', 'documentation'].map((t) => (
                <option key={t} value={t} className="capitalize">{t}</option>
              ))}
            </select>
          </div>

          <input type="number" className="input-field" placeholder="Estimated hours"
            value={form.estimated_hours} min={0.5} step={0.5}
            onChange={(e) => setForm((f) => ({ ...f, estimated_hours: parseFloat(e.target.value) }))} />

          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="btn-secondary flex-1 text-sm py-2">Cancel</button>
            <button
              onClick={() => mutation.mutate({ ...form, project: projectId })}
              disabled={!form.title || mutation.isPending}
              className="btn-primary flex-1 text-sm py-2"
            >
              {mutation.isPending ? 'Adding...' : 'Add Task'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

export default function KanbanPage() {
  const { id: projectId } = useParams<{ id: string }>()
  const queryClient = useQueryClient()
  const [addingToStatus, setAddingToStatus] = useState<TaskStatus | null>(null)
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null)

  const { data: projectData } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId!),
  })

  const { data: boardData, isLoading } = useQuery({
    queryKey: ['board', projectId],
    queryFn: () => tasksApi.board(projectId!),
    refetchInterval: 30000,
  })

  const moveMutation = useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: TaskStatus }) =>
      tasksApi.move(taskId, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['board', projectId] }),
  })

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return
    const { draggableId, destination } = result
    const newStatus = destination.droppableId as TaskStatus
    moveMutation.mutate({ taskId: draggableId, status: newStatus })
  }

  const board = boardData?.data || {}

  return (
    <div className="p-6 h-screen flex flex-col">
      <div className="flex items-center justify-between mb-6 flex-shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{projectData?.data.name}</h1>
          <p className="text-slate-400 text-sm mt-0.5">Kanban Board</p>
        </div>
        <button onClick={() => setAddingToStatus('todo')} className="btn-primary flex items-center gap-2 text-sm">
          <Plus size={15} /> Add Task
        </button>
      </div>

      {isLoading ? (
        <div className="flex gap-4 flex-1">
          {COLUMNS.map((col) => (
            <div key={col.id} className="w-64 flex-shrink-0 glass-card h-48 skeleton" />
          ))}
        </div>
      ) : (
        <DragDropContext onDragEnd={handleDragEnd}>
          <div className="flex gap-3 flex-1 overflow-x-auto pb-4">
            {COLUMNS.map((col) => {
              const tasks: Task[] = board[col.id] || []
              return (
                <div key={col.id} className="w-64 flex-shrink-0 flex flex-col">
                  <div className="flex items-center justify-between mb-3 px-1">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.color }} />
                      <span className="text-sm font-semibold text-slate-300">{col.label}</span>
                      <span className="badge bg-slate-800 text-slate-400 text-xs">{tasks.length}</span>
                    </div>
                    <button onClick={() => setAddingToStatus(col.id)}
                      className="w-6 h-6 rounded-md hover:bg-surface-700 flex items-center justify-center text-slate-500 hover:text-slate-300 transition-colors">
                      <Plus size={13} />
                    </button>
                  </div>

                  <Droppable droppableId={col.id}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={clsx(
                          'flex-1 rounded-xl p-2 min-h-[200px] transition-colors',
                          snapshot.isDraggingOver
                            ? 'bg-brand-900/20 ring-1 ring-brand-500/30'
                            : 'bg-surface-900/30'
                        )}
                      >
                        {tasks.map((task, index) => (
                          <TaskCard key={task.id} task={task} index={index} onOpen={(t) => setDetailTaskId(t.id)} />
                        ))}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </div>
              )
            })}
          </div>
        </DragDropContext>
      )}

      {addingToStatus && (
        <AddTaskModal
          projectId={projectId!}
          defaultStatus={addingToStatus}
          onClose={() => setAddingToStatus(null)}
        />
      )}

      {detailTaskId && (
        <TaskDetailModal
          taskId={detailTaskId}
          projectId={projectId!}
          onClose={() => setDetailTaskId(null)}
        />
      )}
    </div>
  )
}
