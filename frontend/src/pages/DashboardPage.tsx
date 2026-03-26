import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { FolderKanban, CheckCircle2, TrendingUp, Zap, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { projectsApi } from '../api/projects'
import { useAuthStore } from '../store/authStore'
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts'
import type { Project } from '../types'

const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981']

const statusColors: Record<string, string> = {
  draft: '#64748b',
  active: '#6366f1',
  in_progress: '#f59e0b',
  on_hold: '#ef4444',
  completed: '#10b981',
  cancelled: '#374151',
}

function StatCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ElementType; label: string; value: string | number; sub?: string; color: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-card p-5"
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-slate-400 font-medium">{label}</p>
          <p className="text-3xl font-bold text-slate-100 mt-1">{value}</p>
          {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
        </div>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center`} style={{ backgroundColor: `${color}20` }}>
          <Icon size={20} style={{ color }} />
        </div>
      </div>
    </motion.div>
  )
}

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user)
  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsApi.list({ page_size: '100' }),
  })

  const projects = projectsData?.data.results || []

  const stats = {
    total: projects.length,
    active: projects.filter((p: Project) => ['active', 'in_progress'].includes(p.status)).length,
    completed: projects.filter((p: Project) => p.status === 'completed').length,
  }

  const statusDistribution = Object.entries(
    projects.reduce((acc: Record<string, number>, p: Project) => {
      acc[p.status] = (acc[p.status] || 0) + 1
      return acc
    }, {})
  ).map(([name, value]) => ({ name, value }))

  const recentProjects = projects.slice(0, 5)

  // Mock activity data for chart
  const activityData = Array.from({ length: 7 }, (_, i) => ({
    day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i],
    tasks: Math.floor(Math.random() * 15) + 2,
    hours: Math.floor(Math.random() * 8) + 1,
  }))

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <motion.h1
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          className="text-3xl font-bold text-slate-100"
        >
          Good morning, <span className="gradient-text">{user?.first_name || user?.username}!</span>
        </motion.h1>
        <p className="text-slate-400 mt-1">Here's what's happening with your projects.</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard icon={FolderKanban} label="Total Projects" value={stats.total} color="#6366f1" />
        <StatCard icon={Zap} label="Active Projects" value={stats.active} color="#f59e0b" />
        <StatCard icon={CheckCircle2} label="Completed" value={stats.completed} color="#10b981" />
        <StatCard icon={TrendingUp} label="Completion Rate"
          value={stats.total ? `${Math.round((stats.completed / stats.total) * 100)}%` : '0%'}
          color="#8b5cf6"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Activity chart */}
        <div className="glass-card p-6 col-span-2">
          <h3 className="text-base font-semibold text-slate-200 mb-4">Weekly Activity</h3>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={activityData}>
              <defs>
                <linearGradient id="tasksGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="hoursGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="day" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 12 }} />
              <YAxis stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 12 }} />
              <Tooltip
                contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12 }}
                labelStyle={{ color: '#f1f5f9' }}
              />
              <Area type="monotone" dataKey="tasks" stroke="#6366f1" fill="url(#tasksGrad)"
                strokeWidth={2} name="Tasks" />
              <Area type="monotone" dataKey="hours" stroke="#8b5cf6" fill="url(#hoursGrad)"
                strokeWidth={2} name="Hours" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Status pie */}
        <div className="glass-card p-6">
          <h3 className="text-base font-semibold text-slate-200 mb-4">Project Status</h3>
          {statusDistribution.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={statusDistribution} cx="50%" cy="50%"
                  innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value"
                >
                  {statusDistribution.map((entry, index) => (
                    <Cell key={entry.name}
                      fill={statusColors[entry.name] || COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[200px] flex items-center justify-center text-slate-500 text-sm">
              No projects yet
            </div>
          )}
          <div className="mt-3 space-y-1.5">
            {statusDistribution.map((entry) => (
              <div key={entry.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: statusColors[entry.name] || '#6366f1' }} />
                  <span className="text-slate-400 capitalize">{entry.name.replace('_', ' ')}</span>
                </div>
                <span className="text-slate-300 font-medium">{entry.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent projects */}
      <div className="glass-card">
        <div className="flex items-center justify-between p-6 border-b border-slate-800">
          <h3 className="text-base font-semibold text-slate-200">Recent Projects</h3>
          <Link to="/projects" className="text-brand-400 hover:text-brand-300 text-sm font-medium flex items-center gap-1">
            View all <ArrowRight size={14} />
          </Link>
        </div>
        <div className="divide-y divide-slate-800">
          {recentProjects.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              <FolderKanban size={40} className="mx-auto mb-3 opacity-30" />
              <p>No projects yet. <Link to="/projects" className="text-brand-400">Create one!</Link></p>
            </div>
          ) : (
            recentProjects.map((project: Project) => (
              <Link key={project.id} to={`/projects/${project.id}`}
                className="flex items-center gap-4 px-6 py-4 hover:bg-surface-800/50 transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-brand-600/20 flex items-center justify-center flex-shrink-0">
                  <FolderKanban size={16} className="text-brand-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-200 truncate">{project.name}</p>
                  <p className="text-xs text-slate-500 truncate">{project.description}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400">{project.members_count} members</span>
                  <span className={`badge capitalize`}
                    style={{
                      backgroundColor: `${statusColors[project.status]}20`,
                      color: statusColors[project.status],
                      border: `1px solid ${statusColors[project.status]}40`
                    }}
                  >
                    {project.status.replace('_', ' ')}
                  </span>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
