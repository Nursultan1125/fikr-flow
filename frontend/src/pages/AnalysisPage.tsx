import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Brain, RefreshCw, Clock, DollarSign, Users, AlertTriangle } from 'lucide-react'
import { analysisApi } from '../api/analysis'
import { projectsApi } from '../api/projects'
import toast from 'react-hot-toast'
import type { ProjectAnalysis } from '../types'
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell,
} from 'recharts'

const RISK_COLORS = { low: '#10b981', medium: '#f59e0b', high: '#ef4444' }

export default function AnalysisPage() {
  const { id: projectId } = useParams<{ id: string }>()
  const queryClient = useQueryClient()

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

  const runMutation = useMutation({
    mutationFn: () => analysisApi.run(projectId!),
    onSuccess: () => {
      toast.success('Analysis started!')
      queryClient.invalidateQueries({ queryKey: ['analysis', projectId] })
    },
  })

  const analyses: ProjectAnalysis[] = analysisListData?.data.results || []
  const latest = analyses[0]

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Brain className="text-brand-400" size={24} /> AI Analysis
          </h1>
          <p className="text-slate-400 mt-1">{projectData?.data.name}</p>
        </div>
        <button
          onClick={() => runMutation.mutate()}
          disabled={runMutation.isPending || latest?.status === 'processing'}
          className="btn-primary flex items-center gap-2"
        >
          <RefreshCw size={15} className={runMutation.isPending ? 'animate-spin' : ''} />
          {latest?.status === 'processing' ? 'Analyzing...' : 'New Analysis'}
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => <div key={i} className="skeleton h-32" />)}
        </div>
      ) : !latest ? (
        <div className="glass-card p-16 text-center">
          <Brain size={56} className="mx-auto text-slate-700 mb-4" />
          <h3 className="text-lg font-semibold text-slate-400 mb-2">No analysis yet</h3>
          <p className="text-slate-500 mb-6 max-w-sm mx-auto">
            Run an AI analysis to get detailed complexity, cost, and timeline estimates for your project.
          </p>
          <button onClick={() => runMutation.mutate()} className="btn-primary">
            <Brain size={15} className="inline mr-2" />Run Analysis
          </button>
        </div>
      ) : latest.status === 'processing' ? (
        <div className="glass-card p-16 text-center">
          <div className="w-16 h-16 border-4 border-brand-500/30 border-t-brand-500 rounded-full animate-spin mx-auto mb-6" />
          <h3 className="text-lg font-semibold text-slate-200 mb-2">Analyzing your project...</h3>
          <p className="text-slate-400">Gemini AI is processing your specification. This takes about 30-60 seconds.</p>
        </div>
      ) : latest.status === 'failed' ? (
        <div className="glass-card p-10 text-center border border-red-800/30">
          <AlertTriangle size={40} className="mx-auto text-red-400 mb-3" />
          <h3 className="text-lg font-semibold text-slate-200 mb-2">Analysis failed</h3>
          <p className="text-slate-400 text-sm mb-4">{latest.error_message || 'An error occurred'}</p>
          <button onClick={() => runMutation.mutate()} className="btn-primary">Retry</button>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              {
                icon: Brain, label: 'Complexity', color: '#6366f1',
                value: `${latest.overall_complexity}/10`,
                sub: latest.complexity_explanation.slice(0, 50) + '...',
              },
              {
                icon: Clock, label: 'Hours', color: '#8b5cf6',
                value: `${latest.total_hours_min}–${latest.total_hours_max}`,
                sub: 'estimated hours',
              },
              {
                icon: DollarSign, label: 'Budget', color: '#10b981',
                value: `$${(Number(latest.price_min) / 1000).toFixed(0)}k–$${(Number(latest.price_max) / 1000).toFixed(0)}k`,
                sub: latest.price_currency,
              },
              {
                icon: Users, label: 'Team', color: '#f59e0b',
                value: `${latest.recommended_team_size_min}–${latest.recommended_team_size_max}`,
                sub: 'developers',
              },
            ].map(({ icon: Icon, label, color, value, sub }) => (
              <div key={label} className="glass-card p-4">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: `${color}20` }}>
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
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Complexity Breakdown</h3>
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
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Budget Breakdown</h3>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={Object.entries(latest.price_breakdown).map(([k, v]) => ({
                  name: k.replace('_', ' '), value: v,
                }))}>
                  <XAxis dataKey="name" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <YAxis stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip
                    formatter={(v: number) => `$${v.toLocaleString()}`}
                    contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12 }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                    {Object.keys(latest.price_breakdown).map((_, i) => (
                      <Cell key={i} fill={['#6366f1', '#8b5cf6', '#10b981', '#f59e0b', '#f97316'][i % 5]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Team composition */}
          <div className="glass-card p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-4 flex items-center gap-2">
              <Users size={14} className="text-brand-400" /> Recommended Team
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {latest.team_composition.map((member, i) => (
                <div key={i} className="bg-surface-800/60 rounded-xl p-3 border border-slate-700/50">
                  <div className="flex items-start justify-between mb-1">
                    <span className="text-sm font-medium text-slate-200 capitalize">{member.role}</span>
                    <span className="text-lg font-bold text-brand-300">×{member.count}</span>
                  </div>
                  <span className="badge bg-slate-700 text-slate-400 text-xs capitalize mb-2">{member.seniority}</span>
                  <p className="text-xs text-slate-500">{member.hours}h estimated</p>
                </div>
              ))}
            </div>
          </div>

          {/* Risks */}
          {latest.risks.length > 0 && (
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4 flex items-center gap-2">
                <AlertTriangle size={14} className="text-amber-400" /> Project Risks
              </h3>
              <div className="space-y-3">
                {latest.risks.map((risk, i) => (
                  <div key={i} className="flex gap-3 p-3 rounded-xl bg-surface-800/50">
                    <span className="w-2 h-2 rounded-full mt-2 flex-shrink-0"
                      style={{ backgroundColor: RISK_COLORS[risk.level] || '#64748b' }} />
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="badge text-xs capitalize"
                          style={{
                            backgroundColor: `${RISK_COLORS[risk.level]}20`,
                            color: RISK_COLORS[risk.level],
                            border: `1px solid ${RISK_COLORS[risk.level]}40`,
                          }}>
                          {risk.level}
                        </span>
                        <p className="text-sm font-medium text-slate-200">{risk.description}</p>
                      </div>
                      <p className="text-xs text-slate-500">
                        <span className="text-slate-400">Mitigation: </span>{risk.mitigation}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Stack recommendations */}
          <div className="glass-card p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-3">Recommended Tech Stack</h3>
            <div className="flex flex-wrap gap-2">
              {latest.recommended_stack.map((tech) => (
                <span key={tech} className="badge bg-brand-900/30 text-brand-300 border border-brand-700/30 text-sm py-1 px-3">
                  {tech}
                </span>
              ))}
            </div>
          </div>

          {/* History */}
          {analyses.length > 1 && (
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-3">Analysis History</h3>
              <div className="space-y-2">
                {analyses.slice(1).map((a) => (
                  <div key={a.id} className="flex items-center justify-between py-2 border-b border-slate-800 last:border-0">
                    <span className="text-sm text-slate-400">{new Date(a.created_at).toLocaleDateString()}</span>
                    <div className="flex gap-4 text-xs text-slate-500">
                      <span>Complexity: {a.overall_complexity}/10</span>
                      <span>${Number(a.price_min).toLocaleString()}–${Number(a.price_max).toLocaleString()}</span>
                    </div>
                    <span className={`badge text-xs capitalize ${a.status === 'completed' ? 'badge-done' : 'badge-todo'}`}>
                      {a.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  )
}
