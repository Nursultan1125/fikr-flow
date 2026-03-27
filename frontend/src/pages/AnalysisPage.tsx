import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Brain, RefreshCw, Clock, DollarSign, Users, AlertTriangle,
  FileText, CheckCircle2, Scissors, X,
  ToggleLeft, ToggleRight, Calculator, Star,
  ChevronDown, ChevronRight, CheckSquare, Square,
} from 'lucide-react'
import { analysisApi } from '../api/analysis'
import { projectsApi } from '../api/projects'
import { tasksApi } from '../api/tasks'
import toast from 'react-hot-toast'
import type { ProjectAnalysis, Task, SubTask, CostSummary } from '../types'
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, PieChart, Pie,
} from 'recharts'

const RISK_COLORS = { low: '#10b981', medium: '#f59e0b', high: '#ef4444' }

const TASK_TYPE_COLORS: Record<string, string> = {
  feature: '#6366f1', bug: '#ef4444', improvement: '#10b981',
  research: '#f59e0b', design: '#8b5cf6', devops: '#06b6d4', documentation: '#64748b',
}

// ─── Inline subtasks list (fetched on demand when task is expanded) ───────────
function SubtasksList({ taskId }: { taskId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['task-detail', taskId],
    queryFn: () => tasksApi.get(taskId),
    staleTime: 30_000,
  })
  const task: Task | undefined = (data as any)?.data
  const subtasks: SubTask[] = task?.subtasks || []

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
        <div className="w-3 h-3 border border-slate-600 border-t-brand-400 rounded-full animate-spin" />
        Загрузка подзадач…
      </div>
    )
  }

  if (subtasks.length === 0) {
    return (
      <p className="text-xs text-slate-600 italic py-1">Подзадачи не созданы. Нажмите ✂ чтобы сгенерировать.</p>
    )
  }

  const done = subtasks.filter(s => s.status === 'done').length

  return (
    <div>
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
        <CheckSquare size={11} />
        Подзадачи ({done}/{subtasks.length})
      </p>
      <div className="space-y-1">
        {subtasks.map((st) => (
          <div key={st.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-slate-900/40">
            {st.status === 'done'
              ? <CheckSquare size={13} className="text-emerald-500 flex-shrink-0" />
              : <Square size={13} className="text-slate-600 flex-shrink-0" />
            }
            <span className={`text-xs flex-1 ${st.status === 'done' ? 'line-through text-slate-600' : 'text-slate-300'}`}>
              {st.title}
            </span>
            {st.estimated_hours > 0 && (
              <span className="text-xs text-slate-600 flex-shrink-0 flex items-center gap-0.5">
                <Clock size={10} />{st.estimated_hours}ч
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Split dialog — small popover asking for subtask count ────────────────────
function SplitDialog({ task, onConfirm, onClose }: {
  task: Task
  onConfirm: (taskId: string, count: number) => void
  onClose: () => void
}) {
  const [count, setCount] = useState(5)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.92, opacity: 0 }}
        className="glass-card p-5 w-80"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-100 flex items-center gap-2">
            <Scissors size={15} className="text-brand-400" />
            Разбить на подзадачи
          </h3>
          <button onClick={onClose} className="btn-ghost p-1"><X size={15} /></button>
        </div>

        <p className="text-xs text-slate-400 mb-1 truncate">
          <span className="text-slate-300 font-medium">{task.title}</span>
        </p>
        {task.description && (
          <p className="text-xs text-slate-500 mb-4 leading-relaxed line-clamp-2">
            {task.description}
          </p>
        )}

        <div className="mb-5">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Количество подзадач
            </label>
            <span className="text-lg font-bold text-brand-400 tabular-nums w-8 text-center">
              {count}
            </span>
          </div>
          <input
            type="range"
            min={2}
            max={15}
            step={1}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="w-full accent-brand-500 cursor-pointer"
          />
          <div className="flex justify-between text-xs text-slate-600 mt-1 px-0.5">
            <span>2</span>
            <span>5</span>
            <span>10</span>
            <span>15</span>
          </div>
        </div>

        <div className="flex gap-2">
          <button onClick={onClose} className="btn-secondary flex-1 text-sm py-2">
            Отмена
          </button>
          <button
            onClick={() => { onConfirm(task.id, count); onClose() }}
            className="btn-primary flex-1 text-sm py-2 flex items-center justify-center gap-1.5"
          >
            <Scissors size={13} />
            Разделить на {count}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

// ─── Task row: description always visible, subtasks expandable ────────────────
function TaskRow({ task, onSplit, onToggle }: {
  task: Task
  onToggle: (id: string) => void
  onSplit: (taskId: string, count: number) => void
}) {
  const [showSubtasks, setShowSubtasks] = useState(false)
  const [showSplitDialog, setShowSplitDialog] = useState(false)

  return (
    <>
      <div className={`rounded-xl border transition-all ${
        task.included_in_estimate
          ? 'border-slate-700/50 bg-surface-800/30'
          : 'border-slate-800/30 bg-slate-900/20 opacity-60'
      }`}>
        {/* ── Header row ── */}
        <div className="flex items-start gap-3 p-3">
          {/* Estimate toggle */}
          <button
            onClick={() => onToggle(task.id)}
            className={`flex-shrink-0 mt-0.5 transition-colors ${
              task.included_in_estimate
                ? 'text-emerald-400 hover:text-emerald-300'
                : 'text-slate-600 hover:text-slate-400'
            }`}
            title={task.included_in_estimate ? 'Убрать из оценки' : 'Добавить в оценку'}
          >
            {task.included_in_estimate ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
          </button>

          {/* Type dot */}
          <span className="w-2 h-2 rounded-full flex-shrink-0 mt-2"
            style={{ backgroundColor: TASK_TYPE_COLORS[task.task_type] || '#6366f1' }} />

          {/* Main content */}
          <div className="flex-1 min-w-0">
            {/* Title + badges */}
            <p className={`text-sm font-medium leading-snug ${
              task.included_in_estimate ? 'text-slate-200' : 'text-slate-500'
            }`}>
              {task.title}
            </p>

            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span className="text-xs text-slate-500 flex items-center gap-0.5">
                <Clock size={10} />{task.estimated_hours}ч
              </span>
              <span className="badge bg-slate-800 text-slate-500 text-xs capitalize">
                {task.task_type}
              </span>
              <span className={`badge text-xs capitalize ${
                task.priority === 'critical' ? 'badge-critical' :
                task.priority === 'high'     ? 'badge-high'     :
                task.priority === 'medium'   ? 'badge-medium'   : 'badge-low'
              }`}>{task.priority}</span>
              {task.required_role && (
                <span className="badge bg-slate-800 text-slate-500 text-xs">
                  {task.required_role}
                </span>
              )}
            </div>

            {/* Description — always visible */}
            {task.description && (
              <p className="text-xs text-slate-400 leading-relaxed mt-2">
                {task.description}
              </p>
            )}

            {/* Subtasks toggle */}
            <button
              onClick={() => setShowSubtasks(v => !v)}
              className="mt-2 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300 transition-colors"
            >
              {showSubtasks ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              {task.subtasks_count > 0
                ? `Подзадачи (${task.completed_subtasks_count}/${task.subtasks_count})`
                : 'Показать подзадачи'}
            </button>
          </div>

          {/* Split button */}
          <button
            onClick={() => setShowSplitDialog(true)}
            className="flex-shrink-0 p-1.5 hover:bg-slate-700 rounded-lg text-slate-500 hover:text-brand-300 transition-colors mt-0.5"
            title="Разбить на подзадачи (AI)"
          >
            <Scissors size={14} />
          </button>
        </div>

        {/* ── Subtasks (expand on demand) ── */}
        <AnimatePresence>
          {showSubtasks && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="px-4 pb-4 border-t border-slate-800 pt-3">
                <SubtasksList taskId={task.id} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Split dialog ── */}
      <AnimatePresence>
        {showSplitDialog && (
          <SplitDialog
            task={task}
            onConfirm={onSplit}
            onClose={() => setShowSplitDialog(false)}
          />
        )}
      </AnimatePresence>
    </>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function AnalysisPage() {
  const { id: projectId } = useParams<{ id: string }>()
  const queryClient = useQueryClient()
  const [generatingTz, setGeneratingTz] = useState(false)
  const [showTz, setShowTz] = useState(false)

  const { data: projectData } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId!),
  })

  const { data: analysisListData, isLoading } = useQuery({
    queryKey: ['analysis', projectId],
    queryFn: () => analysisApi.list({ project: projectId! }),
    refetchInterval: 3000,
    enabled: !!projectId,
  })

  const { data: tasksData } = useQuery({
    queryKey: ['tasks', projectId],
    queryFn: () => tasksApi.list({ project: projectId!, page_size: '200' }),
    enabled: !!projectId,
  })

  const { data: costData, refetch: refetchCost } = useQuery({
    queryKey: ['cost-summary', projectId],
    queryFn: () => analysisApi.costSummary(projectId!),
    enabled: !!projectId,
  })

  const runMutation = useMutation({
    mutationFn: () => analysisApi.run(projectId!),
    onSuccess: () => {
      toast.success('Анализ запущен!')
      queryClient.invalidateQueries({ queryKey: ['analysis', projectId] })
    },
    onError: (err: any) => toast.error(err?.response?.data?.detail || 'Ошибка'),
  })

  const toggleEstimateMutation = useMutation({
    mutationFn: (taskId: string) => tasksApi.toggleEstimate(taskId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', projectId] })
      refetchCost()
    },
  })

  const splitMutation = useMutation({
    mutationFn: ({ taskId, count }: { taskId: string; count: number }) =>
      tasksApi.splitToSubtasks(taskId, count),
    onSuccess: (res) => {
      const n = (res as any).data?.subtasks?.length || 0
      toast.success(`Создано ${n} подзадач`)
      queryClient.invalidateQueries({ queryKey: ['tasks', projectId] })
      queryClient.invalidateQueries({ queryKey: ['task-detail'] })
    },
    onError: () => toast.error('Ошибка разбивки на подзадачи'),
  })

  const analyses: ProjectAnalysis[] = analysisListData?.data.results || []
  const latest = analyses[0]
  const tasks: Task[] = tasksData?.data.results || []
  const cost: CostSummary | null = (costData as any)?.data || null
  const project = projectData?.data

  const handleGenerateTz = async () => {
    setGeneratingTz(true)
    try {
      await analysisApi.generateTz(projectId!)
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      toast.success('ТЗ сгенерировано!')
      setShowTz(true)
    } catch { toast.error('Ошибка генерации ТЗ') }
    finally { setGeneratingTz(false) }
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Brain className="text-brand-400" size={24} /> AI Анализ
          </h1>
          <p className="text-slate-400 mt-1">{project?.name}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={handleGenerateTz} disabled={generatingTz}
            className="btn-secondary flex items-center gap-2 text-sm">
            <FileText size={15} />
            {generatingTz ? 'Генерирую ТЗ...' : 'Создать ТЗ'}
          </button>
          <button
            onClick={() => runMutation.mutate()}
            disabled={runMutation.isPending || latest?.status === 'processing'}
            className="btn-primary flex items-center gap-2"
          >
            <RefreshCw size={15} className={runMutation.isPending ? 'animate-spin' : ''} />
            {latest?.status === 'processing' ? 'Анализирую...' : 'Новый анализ'}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-32" />)}</div>
      ) : !latest ? (
        <div className="glass-card p-16 text-center">
          <Brain size={56} className="mx-auto text-slate-700 mb-4" />
          <h3 className="text-lg font-semibold text-slate-400 mb-2">Анализ не запущен</h3>
          <p className="text-slate-500 mb-6 max-w-sm mx-auto">
            Запустите AI-анализ для получения оценки сложности, стоимости и сроков
          </p>
          <button onClick={() => runMutation.mutate()} className="btn-primary">
            <Brain size={15} className="inline mr-2" />Запустить анализ
          </button>
        </div>
      ) : latest.status === 'processing' ? (
        <div className="glass-card p-16 text-center">
          <div className="w-16 h-16 border-4 border-brand-500/30 border-t-brand-500 rounded-full animate-spin mx-auto mb-6" />
          <h3 className="text-lg font-semibold text-slate-200 mb-2">Анализирую проект…</h3>
          <p className="text-slate-400">Gemini AI обрабатывает спецификацию. Около 30-60 секунд.</p>
        </div>
      ) : latest.status === 'failed' ? (
        <div className="glass-card p-10 text-center border border-red-800/30">
          <AlertTriangle size={40} className="mx-auto text-red-400 mb-3" />
          <h3 className="text-lg font-semibold text-slate-200 mb-2">Анализ не удался</h3>
          <p className="text-slate-400 text-sm mb-4">{latest.error_message || 'Произошла ошибка'}</p>
          <button onClick={() => runMutation.mutate()} className="btn-primary">Повторить</button>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { icon: Brain, label: 'Сложность', color: '#6366f1', value: `${latest.overall_complexity}/10`, sub: latest.complexity_explanation.slice(0, 50) + '…' },
              { icon: Clock, label: 'Часы', color: '#8b5cf6', value: `${latest.total_hours_min}–${latest.total_hours_max}`, sub: 'расчётных часов' },
              { icon: DollarSign, label: 'Бюджет', color: '#10b981', value: `$${(Number(latest.price_min) / 1000).toFixed(0)}k–$${(Number(latest.price_max) / 1000).toFixed(0)}k`, sub: latest.price_currency },
              { icon: Users, label: 'Команда', color: '#f59e0b', value: `${latest.recommended_team_size_min}–${latest.recommended_team_size_max}`, sub: 'разработчиков' },
            ].map(({ icon: Icon, label, color, value, sub }) => (
              <div key={label} className="glass-card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${color}20` }}>
                    <Icon size={14} style={{ color }} />
                  </div>
                  <span className="text-xs text-slate-500">{label}</span>
                </div>
                <p className="text-2xl font-bold text-slate-100">{value}</p>
                <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{sub}</p>
              </div>
            ))}
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Сложность по категориям</h3>
              <ResponsiveContainer width="100%" height={240}>
                <RadarChart data={Object.entries(latest.complexity_breakdown).map(([k, v]) => ({
                  subject: k.charAt(0).toUpperCase() + k.slice(1), A: v, fullMark: 10,
                }))}>
                  <PolarGrid stroke="#334155" />
                  <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                  <PolarRadiusAxis angle={90} domain={[0, 10]} tick={{ fill: '#64748b', fontSize: 10 }} />
                  <Radar dataKey="A" stroke="#6366f1" fill="#6366f1" fillOpacity={0.35} strokeWidth={2} />
                </RadarChart>
              </ResponsiveContainer>
            </div>

            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Распределение бюджета</h3>
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={Object.entries(latest.price_breakdown).map(([k, v]) => ({ name: k.replace(/_/g, ' '), value: v }))}
                    cx="50%" cy="50%" outerRadius={80} dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                    labelLine={false}
                  >
                    {Object.keys(latest.price_breakdown).map((_, i) => (
                      <Cell key={i} fill={['#6366f1', '#8b5cf6', '#10b981', '#f59e0b', '#f97316'][i % 5]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => `$${v.toLocaleString()}`}
                    contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Hours breakdown bar */}
          <div className="glass-card p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-4">Часы по направлениям</h3>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={Object.entries(latest.hours_breakdown).map(([k, v]) => ({ name: k.replace(/_/g, ' '), hours: v }))} layout="vertical">
                <XAxis type="number" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={100} stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12 }} />
                <Bar dataKey="hours" fill="#6366f1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Cost summary with rate */}
          {cost && (
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4 flex items-center gap-2">
                <Calculator size={14} className="text-emerald-400" /> Расчёт стоимости (по ставке)
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                <div className="text-center">
                  <p className="text-xs text-slate-500">Ставка</p>
                  <p className="text-xl font-bold text-emerald-300">${cost.developer_rate}/ч</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-slate-500">Включённые задачи</p>
                  <p className="text-xl font-bold text-slate-200">{cost.included_tasks_count}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-slate-500">Всего часов</p>
                  <p className="text-xl font-bold text-brand-300">{cost.total_estimated_hours}ч</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-slate-500">Общая стоимость</p>
                  <p className="text-xl font-bold text-emerald-300">${cost.total_estimated_cost.toLocaleString()}</p>
                </div>
              </div>
              {cost.excluded_tasks_count > 0 && (
                <p className="text-xs text-slate-500 text-center">
                  {cost.excluded_tasks_count} задач исключено из оценки
                </p>
              )}
            </div>
          )}

          {/* Tasks with estimate toggles */}
          {tasks.length > 0 && (
            <div className="glass-card p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-slate-300 flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-brand-400" /> Задачи ({tasks.length})
                </h3>
                <div className="flex items-center gap-4 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><ToggleRight size={12} className="text-emerald-400" /> включена в оценку</span>
                  <span className="flex items-center gap-1"><Scissors size={12} className="text-brand-400" /> разбить на подзадачи</span>
                </div>
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {tasks.map(task => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    onToggle={(id) => toggleEstimateMutation.mutate(id)}
                    onSplit={(id, count) => splitMutation.mutate({ taskId: id, count })}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Team composition */}
          <div className="glass-card p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-4 flex items-center gap-2">
              <Users size={14} className="text-brand-400" /> Рекомендуемая команда
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {latest.team_composition.map((member, i) => (
                <div key={i} className="bg-surface-800/60 rounded-xl p-3 border border-slate-700/50">
                  <div className="flex items-start justify-between mb-1">
                    <span className="text-sm font-medium text-slate-200 capitalize">{member.role}</span>
                    <span className="text-lg font-bold text-brand-300">×{member.count}</span>
                  </div>
                  <span className="badge bg-slate-700 text-slate-400 text-xs capitalize mb-2">{member.seniority}</span>
                  <p className="text-xs text-slate-500">{member.hours}ч</p>
                  {member.rate_per_hour && (
                    <p className="text-xs text-emerald-500">${member.rate_per_hour}/ч</p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Milestones */}
          {latest.suggested_milestones.length > 0 && (
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Вехи проекта</h3>
              <div className="relative">
                <div className="absolute left-4 top-0 bottom-0 w-px bg-slate-700" />
                <div className="space-y-5">
                  {latest.suggested_milestones.map((m, i) => (
                    <div key={i} className="flex gap-4 relative pl-10">
                      <div className="absolute left-2.5 top-1.5 w-3 h-3 rounded-full bg-brand-500 border-2 border-surface-900" />
                      <div>
                        <p className="text-sm font-medium text-slate-200">{m.title}</p>
                        <p className="text-xs text-slate-500 mb-1">Неделя {m.week}</p>
                        <ul className="space-y-0.5">
                          {m.deliverables.map((d, j) => (
                            <li key={j} className="text-xs text-slate-400">• {d}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Risks */}
          {latest.risks.length > 0 && (
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4 flex items-center gap-2">
                <AlertTriangle size={14} className="text-amber-400" /> Риски проекта
              </h3>
              <div className="space-y-3">
                {latest.risks.map((risk, i) => (
                  <div key={i} className="flex gap-3 p-3 rounded-xl bg-surface-800/50">
                    <span className="w-2 h-2 rounded-full mt-2 flex-shrink-0"
                      style={{ backgroundColor: RISK_COLORS[risk.level] || '#64748b' }} />
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="badge text-xs capitalize"
                          style={{ backgroundColor: `${RISK_COLORS[risk.level]}20`, color: RISK_COLORS[risk.level], border: `1px solid ${RISK_COLORS[risk.level]}40` }}>
                          {risk.level}
                        </span>
                        <p className="text-sm font-medium text-slate-200">{risk.description}</p>
                      </div>
                      <p className="text-xs text-slate-500">
                        <span className="text-slate-400">Решение: </span>{risk.mitigation}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recommendations + Stack */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                <Star size={13} className="text-amber-400" /> Рекомендации
              </h3>
              <ul className="space-y-2">
                {latest.recommendations.map((rec, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-400">
                    <CheckCircle2 size={13} className="text-emerald-400 mt-0.5 flex-shrink-0" />{rec}
                  </li>
                ))}
              </ul>
            </div>
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-3">Рекомендуемый стек</h3>
              <div className="flex flex-wrap gap-2">
                {latest.recommended_stack.map((tech) => (
                  <span key={tech} className="badge bg-brand-900/30 text-brand-300 border border-brand-700/30 text-sm py-1 px-3">{tech}</span>
                ))}
              </div>
            </div>
          </div>

          {/* History */}
          {analyses.length > 1 && (
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-3">История анализов</h3>
              <div className="space-y-2">
                {analyses.slice(1).map((a) => (
                  <div key={a.id} className="flex items-center justify-between py-2 border-b border-slate-800 last:border-0">
                    <span className="text-sm text-slate-400">{new Date(a.created_at).toLocaleDateString('ru-RU')}</span>
                    <div className="flex gap-4 text-xs text-slate-500">
                      <span>Сложность: {a.overall_complexity}/10</span>
                      <span>${Number(a.price_min).toLocaleString()}–${Number(a.price_max).toLocaleString()}</span>
                    </div>
                    <span className={`badge text-xs capitalize ${a.status === 'completed' ? 'badge-done' : 'badge-todo'}`}>{a.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* TZ Modal */}
      {showTz && project?.technical_spec && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-4xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-slate-800">
              <h2 className="text-xl font-semibold text-slate-100 flex items-center gap-2">
                <FileText size={18} className="text-brand-400" /> Техническое Задание
              </h2>
              <button onClick={() => setShowTz(false)} className="text-slate-400 hover:text-slate-200 text-xl">✕</button>
            </div>
            <div className="overflow-y-auto p-6">
              <pre className="whitespace-pre-wrap text-slate-300 text-sm font-sans leading-relaxed">
                {project.technical_spec}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
