import { useState, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Kanban, Brain, FileText, Mic, Settings,
  ArrowLeft, AlertTriangle,
  Layers, BarChart3, Upload, File, Trash2, Globe,
  DollarSign, MessageSquare, RefreshCw,
} from 'lucide-react'
import { projectsApi } from '../api/projects'
import { analysisApi } from '../api/analysis'
import { documentsApi } from '../api/documents'
import toast from 'react-hot-toast'
import type { ProjectAnalysis, ProjectDocument } from '../types'
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
} from 'recharts'

function ComplexityBadge({ score }: { score: number }) {
  const colors = ['', '#10b981', '#22d3ee', '#6366f1', '#f59e0b', '#f97316', '#ef4444',
    '#dc2626', '#b91c1c', '#991b1b', '#7f1d1d']
  const color = colors[Math.min(score, 10)] || '#6366f1'
  return (
    <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold border-2"
      style={{ borderColor: color, color, backgroundColor: `${color}15` }}>
      {score}
    </div>
  )
}

function AnalysisCard({ analysis }: { analysis: ProjectAnalysis }) {
  const complexityData = Object.entries(analysis.complexity_breakdown).map(([k, v]) => ({
    subject: k.charAt(0).toUpperCase() + k.slice(1), A: v, fullMark: 10,
  }))
  const hoursData = Object.entries(analysis.hours_breakdown).map(([k, v]) => ({
    name: k.replace(/_/g, ' '), hours: v,
  }))

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-4 text-center">
          <p className="text-xs text-slate-500 mb-1">Сложность</p>
          <div className="flex justify-center"><ComplexityBadge score={analysis.overall_complexity} /></div>
          <p className="text-xs text-slate-400 mt-1">из 10</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-xs text-slate-500 mb-1">Часы</p>
          <p className="text-2xl font-bold text-brand-300">{analysis.total_hours_min}–{analysis.total_hours_max}</p>
          <p className="text-xs text-slate-400">ч.</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-xs text-slate-500 mb-1">Стоимость</p>
          <p className="text-xl font-bold text-emerald-300">
            ${Number(analysis.price_min).toLocaleString()}–${Number(analysis.price_max).toLocaleString()}
          </p>
          <p className="text-xs text-slate-400">{analysis.price_currency}</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-xs text-slate-500 mb-1">Сроки</p>
          <p className="text-2xl font-bold text-amber-300">{analysis.timeline_days_min}–{analysis.timeline_days_max}</p>
          <p className="text-xs text-slate-400">дней</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-4">Сложность по категориям</h4>
          <ResponsiveContainer width="100%" height={200}>
            <RadarChart data={complexityData}>
              <PolarGrid stroke="#334155" />
              <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <PolarRadiusAxis angle={90} domain={[0, 10]} tick={{ fill: '#64748b', fontSize: 10 }} />
              <Radar name="Сложность" dataKey="A" stroke="#6366f1" fill="#6366f1" fillOpacity={0.3} strokeWidth={2} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-4">Часы по категориям</h4>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={hoursData} layout="vertical">
              <XAxis type="number" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={95} stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12 }} />
              <Bar dataKey="hours" fill="#6366f1" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {analysis.risks.length > 0 && (
        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <AlertTriangle size={14} className="text-amber-400" /> Риски
          </h4>
          <div className="space-y-3">
            {analysis.risks.map((risk, i) => (
              <div key={i} className="flex gap-3 py-2 border-b border-slate-800 last:border-0">
                <span className={`badge flex-shrink-0 ${risk.level === 'high' ? 'badge-critical' : risk.level === 'medium' ? 'badge-medium' : 'badge-low'}`}>
                  {risk.level}
                </span>
                <div>
                  <p className="text-sm text-slate-300">{risk.description}</p>
                  <p className="text-xs text-slate-500 mt-1">Решение: {risk.mitigation}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function DocTypeIcon({ type }: { type: string }) {
  const colors: Record<string, string> = {
    pdf: '#ef4444', docx: '#3b82f6', doc: '#3b82f6', txt: '#6366f1', other: '#6b7280'
  }
  return (
    <div className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold"
      style={{ backgroundColor: `${colors[type] || '#6b7280'}20`, color: colors[type] || '#6b7280' }}>
      {type.toUpperCase()}
    </div>
  )
}

function DocumentsSection({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  const { data: docsData } = useQuery({
    queryKey: ['documents', projectId],
    queryFn: () => documentsApi.list({ project: projectId }),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => documentsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['documents', projectId] })
      toast.success('Документ удалён')
    },
  })

  const docs: ProjectDocument[] = docsData?.data?.results || []

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('project', projectId)
      await documentsApi.upload(fd)
      queryClient.invalidateQueries({ queryKey: ['documents', projectId] })
      toast.success('Документ загружен и обрабатывается')
    } catch {
      toast.error('Ошибка загрузки')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const statusColor: Record<string, string> = {
    uploaded: 'text-slate-400', processing: 'text-amber-400',
    completed: 'text-emerald-400', failed: 'text-red-400',
  }
  const statusLabel: Record<string, string> = {
    uploaded: 'Загружен', processing: 'Обработка...', completed: 'Готов', failed: 'Ошибка',
  }

  return (
    <div className="glass-card p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-slate-200 flex items-center gap-2">
          <File size={14} className="text-brand-400" /> Документы проекта
        </h3>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="btn-primary text-xs flex items-center gap-1.5 py-1.5 px-3"
        >
          {uploading ? <RefreshCw size={12} className="animate-spin" /> : <Upload size={12} />}
          {uploading ? 'Загрузка...' : 'Загрузить'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.doc,.docx,.txt"
          onChange={handleUpload}
          className="hidden"
        />
      </div>

      {docs.length === 0 ? (
        <div
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-slate-700 rounded-xl p-6 text-center cursor-pointer hover:border-brand-500 transition-colors"
        >
          <Upload size={24} className="mx-auto text-slate-600 mb-2" />
          <p className="text-sm text-slate-500">Загрузите PDF, DOCX или TXT файлы</p>
          <p className="text-xs text-slate-600 mt-1">Текст будет извлечён и использован для AI-анализа</p>
        </div>
      ) : (
        <div className="space-y-2">
          {docs.map((doc) => (
            <div key={doc.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-900/50 hover:bg-slate-800/50 transition-colors group">
              <DocTypeIcon type={doc.document_type} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-200 truncate">{doc.original_filename}</p>
                <div className="flex items-center gap-3 mt-0.5">
                  <span className={`text-xs ${statusColor[doc.processing_status]}`}>
                    {statusLabel[doc.processing_status]}
                  </span>
                  {doc.word_count && (
                    <span className="text-xs text-slate-500">{doc.word_count.toLocaleString()} слов</span>
                  )}
                  {doc.page_count && (
                    <span className="text-xs text-slate-500">{doc.page_count} стр.</span>
                  )}
                </div>
              </div>
              <button
                onClick={() => deleteMutation.mutate(doc.id)}
                className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 hover:bg-red-900/30 rounded-lg text-red-400"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ProjectSettingsPanel({ projectId, project }: { projectId: string; project: any }) {
  const queryClient = useQueryClient()
  const [language, setLanguage] = useState<'ru' | 'en'>(project.preferred_language || 'ru')
  const [rate, setRate] = useState(project.developer_rate || '')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      await projectsApi.update(projectId, { preferred_language: language, developer_rate: rate || null })
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      toast.success('Настройки сохранены')
    } catch {
      toast.error('Ошибка сохранения')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="glass-card p-5 space-y-4">
      <h3 className="font-semibold text-slate-200 flex items-center gap-2">
        <Settings size={14} className="text-brand-400" /> Настройки AI
      </h3>

      <div>
        <label className="text-xs text-slate-500 mb-1.5 flex items-center gap-1.5">
          <Globe size={11} /> Язык AI-ответов
        </label>
        <div className="flex gap-2">
          {(['ru', 'en'] as const).map((lang) => (
            <button
              key={lang}
              onClick={() => setLanguage(lang)}
              className={`flex-1 py-2 rounded-xl text-sm font-medium transition-colors ${
                language === lang
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              }`}
            >
              {lang === 'ru' ? '🇷🇺 Русский' : '🇺🇸 English'}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="text-xs text-slate-500 mb-1.5 flex items-center gap-1.5">
          <DollarSign size={11} /> Ставка разработчика ($/час)
        </label>
        <input
          type="number"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          placeholder="Например: 50"
          className="input-field w-full"
          min={0}
          step={5}
        />
        <p className="text-xs text-slate-600 mt-1">Используется для расчёта стоимости задач</p>
      </div>

      <button
        onClick={handleSave}
        disabled={saving}
        className="btn-primary w-full text-sm"
      >
        {saving ? 'Сохранение...' : 'Сохранить'}
      </button>
    </div>
  )
}

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showTzModal, setShowTzModal] = useState(false)
  const [generatingTz, setGeneratingTz] = useState(false)

  const { data: projectData, isLoading } = useQuery({
    queryKey: ['project', id],
    queryFn: () => projectsApi.get(id!),
  })

  const { data: analysisData } = useQuery({
    queryKey: ['analysis', id],
    queryFn: () => analysisApi.list({ project: id! }),
    enabled: !!id,
  })

  const runAnalysisMutation = useMutation({
    mutationFn: () => analysisApi.run(id!),
    onSuccess: () => {
      toast.success('Анализ запущен! Результаты появятся через 30-60 секунд.')
      queryClient.invalidateQueries({ queryKey: ['analysis', id] })
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.detail || 'Ошибка запуска анализа')
    },
  })

  const handleGenerateTz = async () => {
    setGeneratingTz(true)
    try {
      await analysisApi.generateTz(id!)
      queryClient.invalidateQueries({ queryKey: ['project', id] })
      toast.success('Профессиональное ТЗ сгенерировано!')
      setShowTzModal(true)
    } catch {
      toast.error('Ошибка генерации ТЗ')
    } finally {
      setGeneratingTz(false)
    }
  }

  const project = projectData?.data
  const latestAnalysis: ProjectAnalysis | undefined = analysisData?.data.results?.[0]

  if (isLoading) return (
    <div className="p-8">
      <div className="skeleton h-8 w-64 mb-4" />
      <div className="skeleton h-4 w-96 mb-8" />
      <div className="grid grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24" />)}
      </div>
    </div>
  )

  if (!project) return null

  const quickLinks = [
    { to: `/projects/${id}/kanban`, icon: Kanban, label: 'Канбан', color: '#6366f1' },
    { to: `/projects/${id}/analysis`, icon: Brain, label: 'AI Анализ', color: '#8b5cf6' },
    { to: `/projects/${id}/contract`, icon: FileText, label: 'Контракт', color: '#10b981' },
    { to: `/projects/${id}/audio`, icon: Mic, label: 'Аудио', color: '#f59e0b' },
    { to: `/projects/${id}/chat`, icon: MessageSquare, label: 'Чат с AI', color: '#06b6d4' },
  ]

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <button onClick={() => navigate('/projects')}
        className="flex items-center gap-2 text-slate-400 hover:text-slate-200 transition-colors mb-6 text-sm">
        <ArrowLeft size={16} /> Назад к проектам
      </button>

      <div className="flex items-start justify-between mb-8">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-slate-100">{project.name}</h1>
            {project.is_partially_implemented && (
              <span className="badge bg-amber-900/30 text-amber-300 border border-amber-700/30">
                <Layers size={11} className="mr-1" />Частичная реализация
              </span>
            )}
            <span className="badge bg-slate-800 text-slate-400 text-xs">
              {project.preferred_language === 'ru' ? '🇷🇺 RU' : '🇺🇸 EN'}
            </span>
          </div>
          <p className="text-slate-400 max-w-2xl">{project.description}</p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleGenerateTz}
            disabled={generatingTz}
            className="btn-secondary flex items-center gap-2 text-sm"
          >
            <FileText size={15} />
            {generatingTz ? 'Генерация ТЗ...' : 'Создать ТЗ'}
          </button>
          <button
            onClick={() => runAnalysisMutation.mutate()}
            disabled={runAnalysisMutation.isPending}
            className="btn-primary flex items-center gap-2 text-sm"
          >
            <Brain size={15} />
            {runAnalysisMutation.isPending ? 'Анализ...' : 'Запустить анализ'}
          </button>
        </div>
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-8">
        {quickLinks.map(({ to, icon: Icon, label, color }) => (
          <Link key={to} to={to} className="glass-card-hover p-4 flex items-center gap-3 group">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-110"
              style={{ backgroundColor: `${color}20` }}>
              <Icon size={18} style={{ color }} />
            </div>
            <span className="font-medium text-slate-300 group-hover:text-slate-100 text-sm">{label}</span>
          </Link>
        ))}
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Left column */}
        <div className="space-y-6">
          {/* Project info */}
          <div className="glass-card p-5 space-y-4">
            <h3 className="font-semibold text-slate-200 flex items-center gap-2">
              <Settings size={14} className="text-brand-400" /> Информация о проекте
            </h3>
            <div className="space-y-3 text-sm">
              {[
                ['Статус', project.status.replace(/_/g, ' ')],
                ['Приоритет', project.priority],
                ['Участники', project.members_count],
                project.developer_rate ? ['Ставка', `$${project.developer_rate}/ч`] : null,
                project.budget_min ? ['Бюджет', `$${Number(project.budget_min).toLocaleString()}–$${Number(project.budget_max).toLocaleString()}`] : null,
                project.start_date ? ['Старт', project.start_date] : null,
              ].filter((row): row is [string, string | number] => row !== null).map(([label, value]) => (
                <div key={label as string} className="flex justify-between">
                  <span className="text-slate-500">{label}</span>
                  <span className="text-slate-300 capitalize">{String(value)}</span>
                </div>
              ))}
            </div>
            {project.tech_stack.length > 0 && (
              <div>
                <p className="text-slate-500 text-xs mb-2">Стек технологий</p>
                <div className="flex flex-wrap gap-1.5">
                  {project.tech_stack.map((t) => (
                    <span key={t} className="badge bg-brand-900/30 text-brand-400 border border-brand-700/30 text-xs">{t}</span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Settings */}
          <ProjectSettingsPanel projectId={id!} project={project} />
        </div>

        {/* Right: analysis */}
        <div className="lg:col-span-2">
          {latestAnalysis && latestAnalysis.status === 'completed' ? (
            <>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                  <BarChart3 size={14} className="text-brand-400" /> Последний анализ
                </h3>
                <Link to={`/projects/${id}/analysis`} className="text-xs text-brand-400 hover:text-brand-300">
                  Полный анализ →
                </Link>
              </div>
              <AnalysisCard analysis={latestAnalysis} />
            </>
          ) : (
            <div className="glass-card flex items-center justify-center p-12 h-full">
              <div className="text-center">
                <Brain size={48} className="mx-auto text-slate-700 mb-3" />
                {latestAnalysis?.status === 'processing' ? (
                  <>
                    <div className="w-8 h-8 border-2 border-brand-500/30 border-t-brand-500 rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-slate-400 font-medium">AI анализирует проект...</p>
                    <p className="text-slate-500 text-sm mt-1">Подождите 30-60 секунд</p>
                  </>
                ) : (
                  <>
                    <p className="text-slate-400 font-medium mb-2">Анализ не запущен</p>
                    <p className="text-slate-500 text-sm mb-4">
                      Загрузите документы или добавьте описание, затем запустите AI-анализ
                    </p>
                    <button onClick={() => runAnalysisMutation.mutate()} className="btn-primary text-sm">
                      <Brain size={14} className="inline mr-2" />Запустить анализ
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Documents */}
      <DocumentsSection projectId={id!} />

      {/* TZ Modal */}
      {showTzModal && project.technical_spec && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-4xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-slate-800">
              <h2 className="text-xl font-semibold text-slate-100">Техническое Задание</h2>
              <button onClick={() => setShowTzModal(false)} className="text-slate-400 hover:text-slate-200">✕</button>
            </div>
            <div className="overflow-y-auto p-6 prose prose-invert prose-sm max-w-none">
              <pre className="whitespace-pre-wrap text-slate-300 text-sm font-sans">{project.technical_spec}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
