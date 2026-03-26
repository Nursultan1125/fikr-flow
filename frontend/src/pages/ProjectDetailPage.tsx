import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Kanban, Brain, FileText, Mic, Users, Settings,
  Calendar, ArrowLeft, CheckCircle2,
  AlertTriangle, Layers, BarChart3,
} from 'lucide-react'
import { projectsApi } from '../api/projects'
import { analysisApi } from '../api/analysis'
import toast from 'react-hot-toast'
import type { ProjectAnalysis } from '../types'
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
    name: k.replace('_', ' '), hours: v,
  }))

  return (
    <div className="space-y-6">
      {/* Summary row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-4 text-center">
          <p className="text-xs text-slate-500 mb-1">Complexity</p>
          <div className="flex justify-center">
            <ComplexityBadge score={analysis.overall_complexity} />
          </div>
          <p className="text-xs text-slate-400 mt-1">out of 10</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-xs text-slate-500 mb-1">Estimated Hours</p>
          <p className="text-2xl font-bold text-brand-300">{analysis.total_hours_min}–{analysis.total_hours_max}</p>
          <p className="text-xs text-slate-400">hours</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-xs text-slate-500 mb-1">Price Range</p>
          <p className="text-xl font-bold text-emerald-300">
            ${Number(analysis.price_min).toLocaleString()}–${Number(analysis.price_max).toLocaleString()}
          </p>
          <p className="text-xs text-slate-400">{analysis.price_currency}</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-xs text-slate-500 mb-1">Timeline</p>
          <p className="text-2xl font-bold text-amber-300">{analysis.timeline_days_min}–{analysis.timeline_days_max}</p>
          <p className="text-xs text-slate-400">days</p>
        </div>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-4">Complexity Breakdown</h4>
          <ResponsiveContainer width="100%" height={220}>
            <RadarChart data={complexityData}>
              <PolarGrid stroke="#334155" />
              <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 12 }} />
              <PolarRadiusAxis angle={90} domain={[0, 10]} tick={{ fill: '#64748b', fontSize: 10 }} />
              <Radar name="Complexity" dataKey="A" stroke="#6366f1" fill="#6366f1" fillOpacity={0.3} strokeWidth={2} />
            </RadarChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-4">Hours by Category</h4>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={hoursData} layout="vertical">
              <XAxis type="number" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={90} stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12 }} />
              <Bar dataKey="hours" fill="#6366f1" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Team & Stack */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <Users size={14} className="text-brand-400" /> Team Composition
          </h4>
          <p className="text-sm text-slate-400 mb-3">
            {analysis.recommended_team_size_min}–{analysis.recommended_team_size_max} developers recommended
          </p>
          <div className="space-y-2">
            {analysis.team_composition.map((member, i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b border-slate-800 last:border-0">
                <div>
                  <span className="text-sm font-medium text-slate-200 capitalize">{member.role}</span>
                  <span className="ml-2 badge bg-slate-800 text-slate-400 text-xs capitalize">{member.seniority}</span>
                </div>
                <div className="text-right">
                  <span className="text-sm text-brand-300 font-medium">×{member.count}</span>
                  <span className="text-xs text-slate-500 ml-2">{member.hours}h</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3">Recommended Stack</h4>
          <div className="flex flex-wrap gap-2 mb-4">
            {analysis.recommended_stack.map((tech) => (
              <span key={tech} className="badge bg-brand-900/30 text-brand-300 border border-brand-700/30">
                {tech}
              </span>
            ))}
          </div>

          <h4 className="text-sm font-semibold text-slate-300 mb-3 mt-4">Recommendations</h4>
          <ul className="space-y-2">
            {analysis.recommendations.slice(0, 4).map((rec, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-slate-400">
                <CheckCircle2 size={14} className="text-emerald-400 mt-0.5 flex-shrink-0" />
                {rec}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Risks */}
      {analysis.risks.length > 0 && (
        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <AlertTriangle size={14} className="text-amber-400" /> Risks
          </h4>
          <div className="space-y-3">
            {analysis.risks.map((risk, i) => (
              <div key={i} className="flex gap-3 py-2 border-b border-slate-800 last:border-0">
                <span className={`badge flex-shrink-0 ${risk.level === 'high' ? 'badge-critical' : risk.level === 'medium' ? 'badge-medium' : 'badge-low'}`}>
                  {risk.level}
                </span>
                <div>
                  <p className="text-sm text-slate-300">{risk.description}</p>
                  <p className="text-xs text-slate-500 mt-1">Mitigation: {risk.mitigation}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Milestones */}
      {analysis.suggested_milestones.length > 0 && (
        <div className="glass-card p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-4 flex items-center gap-2">
            <Calendar size={14} className="text-brand-400" /> Suggested Milestones
          </h4>
          <div className="relative">
            <div className="absolute left-4 top-0 bottom-0 w-px bg-slate-700" />
            <div className="space-y-4">
              {analysis.suggested_milestones.map((m, i) => (
                <div key={i} className="flex gap-4 relative pl-10">
                  <div className="absolute left-2.5 top-1 w-3 h-3 rounded-full bg-brand-500 border-2 border-surface-900" />
                  <div>
                    <p className="text-sm font-medium text-slate-200">{m.title}</p>
                    <p className="text-xs text-slate-500 mb-1">Week {m.week}</p>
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
    </div>
  )
}

export default function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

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
      toast.success('Analysis started! Check back in a moment.')
      queryClient.invalidateQueries({ queryKey: ['analysis', id] })
    },
  })

  const project = projectData?.data
  const latestAnalysis: ProjectAnalysis | undefined = analysisData?.data.results?.[0]

  if (isLoading) {
    return (
      <div className="p-8">
        <div className="skeleton h-8 w-64 mb-4" />
        <div className="skeleton h-4 w-96 mb-8" />
        <div className="grid grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24" />)}
        </div>
      </div>
    )
  }

  if (!project) return null

  const quickLinks = [
    { to: `/projects/${id}/kanban`, icon: Kanban, label: 'Kanban Board', color: '#6366f1' },
    { to: `/projects/${id}/analysis`, icon: Brain, label: 'AI Analysis', color: '#8b5cf6' },
    { to: `/projects/${id}/contract`, icon: FileText, label: 'Contract', color: '#10b981' },
    { to: `/projects/${id}/audio`, icon: Mic, label: 'Audio / Meeting', color: '#f59e0b' },
  ]

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Back button */}
      <button onClick={() => navigate('/projects')}
        className="flex items-center gap-2 text-slate-400 hover:text-slate-200 transition-colors mb-6 text-sm">
        <ArrowLeft size={16} /> Back to Projects
      </button>

      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-slate-100">{project.name}</h1>
            {project.is_partially_implemented && (
              <span className="badge bg-amber-900/30 text-amber-300 border border-amber-700/30">
                <Layers size={11} className="mr-1" />Partial
              </span>
            )}
          </div>
          <p className="text-slate-400 max-w-2xl">{project.description}</p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => runAnalysisMutation.mutate()}
            disabled={runAnalysisMutation.isPending}
            className="btn-primary flex items-center gap-2 text-sm"
          >
            <Brain size={15} />
            {runAnalysisMutation.isPending ? 'Analyzing...' : 'Run AI Analysis'}
          </button>
        </div>
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {quickLinks.map(({ to, icon: Icon, label, color }) => (
          <Link key={to} to={to}
            className="glass-card-hover p-4 flex items-center gap-3 group"
          >
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-110"
              style={{ backgroundColor: `${color}20` }}>
              <Icon size={18} style={{ color }} />
            </div>
            <span className="font-medium text-slate-300 group-hover:text-slate-100 text-sm">{label}</span>
          </Link>
        ))}
      </div>

      {/* Project info + Latest analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="glass-card p-5 space-y-4">
          <h3 className="font-semibold text-slate-200 flex items-center gap-2">
            <Settings size={14} className="text-brand-400" /> Project Info
          </h3>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Status</span>
              <span className="text-slate-300 capitalize">{project.status.replace('_', ' ')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Priority</span>
              <span className="text-slate-300 capitalize">{project.priority}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Members</span>
              <span className="text-slate-300">{project.members_count}</span>
            </div>
            {project.budget_min && (
              <div className="flex justify-between">
                <span className="text-slate-500">Budget</span>
                <span className="text-slate-300">${Number(project.budget_min).toLocaleString()}–${Number(project.budget_max).toLocaleString()}</span>
              </div>
            )}
            {project.start_date && (
              <div className="flex justify-between">
                <span className="text-slate-500">Start</span>
                <span className="text-slate-300">{project.start_date}</span>
              </div>
            )}
          </div>

          {project.tech_stack.length > 0 && (
            <div>
              <p className="text-slate-500 text-xs mb-2">Tech Stack</p>
              <div className="flex flex-wrap gap-1.5">
                {project.tech_stack.map((t) => (
                  <span key={t} className="badge bg-brand-900/30 text-brand-400 border border-brand-700/30 text-xs">{t}</span>
                ))}
              </div>
            </div>
          )}
        </div>

        {latestAnalysis && latestAnalysis.status === 'completed' ? (
          <div className="lg:col-span-2">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                <BarChart3 size={14} className="text-brand-400" /> Latest Analysis
              </h3>
              <Link to={`/projects/${id}/analysis`} className="text-xs text-brand-400 hover:text-brand-300">
                View full analysis →
              </Link>
            </div>
            <AnalysisCard analysis={latestAnalysis} />
          </div>
        ) : (
          <div className="lg:col-span-2 glass-card flex items-center justify-center p-12">
            <div className="text-center">
              <Brain size={48} className="mx-auto text-slate-700 mb-3" />
              {latestAnalysis?.status === 'processing' ? (
                <>
                  <div className="w-8 h-8 border-2 border-brand-500/30 border-t-brand-500 rounded-full animate-spin mx-auto mb-3" />
                  <p className="text-slate-400 font-medium">AI is analyzing your project...</p>
                  <p className="text-slate-500 text-sm mt-1">This may take 30-60 seconds</p>
                </>
              ) : (
                <>
                  <p className="text-slate-400 font-medium mb-2">No analysis yet</p>
                  <p className="text-slate-500 text-sm mb-4">Run AI analysis to get complexity, timeline, and cost estimates</p>
                  <button onClick={() => runAnalysisMutation.mutate()} className="btn-primary text-sm">
                    <Brain size={14} className="inline mr-2" />Run Analysis
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
