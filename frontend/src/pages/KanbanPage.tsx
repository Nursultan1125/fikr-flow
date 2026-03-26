import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { useState } from 'react'
import { Plus, X, Clock, Flame } from 'lucide-react'
import { tasksApi } from '../api/tasks'
import { projectsApi } from '../api/projects'
import type { Task, TaskPriority, TaskStatus, TaskType } from '../types'
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd'
import toast from 'react-hot-toast'
import { clsx } from 'clsx'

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

function TaskCard({ task, index }: { task: Task; index: number }) {
  return (
    <Draggable draggableId={task.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className={clsx(
            'glass-card p-3 mb-2 cursor-grab active:cursor-grabbing transition-shadow',
            snapshot.isDragging && 'shadow-glow ring-1 ring-brand-500/50'
          )}
        >
          <div className="flex items-start justify-between gap-2 mb-2">
            <p className="text-sm font-medium text-slate-200 leading-snug line-clamp-2">{task.title}</p>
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
              {task.complexity_score >= 8 && (
                <Flame size={12} className="text-red-400" />
              )}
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
                          <TaskCard key={task.id} task={task} index={index} />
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
    </div>
  )
}
