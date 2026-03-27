import { useState, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, FolderKanban, Search, X, Layers, FileUp, Loader2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { projectsApi } from '../api/projects'
import type { Project } from '../types'
import toast from 'react-hot-toast'

const STATUS_OPTS = ['', 'draft', 'active', 'in_progress', 'on_hold', 'completed', 'cancelled']

function ProjectCard({ project }: { project: Project }) {
  const statusColorMap: Record<string, string> = {
    draft: '#64748b', active: '#6366f1', in_progress: '#f59e0b',
    on_hold: '#ef4444', completed: '#10b981', cancelled: '#374151',
  }
  const color = statusColorMap[project.status] || '#6366f1'

  return (
    <motion.div layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }} className="glass-card-hover p-5 group"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: `${color}20` }}>
          <FolderKanban size={18} style={{ color }} />
        </div>
        <span className="badge capitalize text-xs"
          style={{ backgroundColor: `${color}20`, color, border: `1px solid ${color}40` }}>
          {project.status.replace('_', ' ')}
        </span>
      </div>

      <h3 className="font-semibold text-slate-100 mb-1 line-clamp-1">{project.name}</h3>
      <p className="text-sm text-slate-500 line-clamp-2 mb-4 min-h-[2.5rem]">{project.description || 'No description'}</p>

      {project.tech_stack.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {project.tech_stack.slice(0, 3).map((tech) => (
            <span key={tech} className="badge bg-brand-900/30 text-brand-400 border border-brand-700/30 text-xs">
              {tech}
            </span>
          ))}
          {project.tech_stack.length > 3 && (
            <span className="badge bg-surface-700 text-slate-400 text-xs">+{project.tech_stack.length - 3}</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500">{project.members_count} members</span>
        {project.is_partially_implemented && (
          <span className="text-xs text-amber-400 flex items-center gap-1">
            <Layers size={12} /> Partial
          </span>
        )}
      </div>

      <div className="mt-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
        <Link to={`/projects/${project.id}`} className="btn-primary text-xs py-1.5 px-3 flex-1 text-center">
          Open
        </Link>
        <Link to={`/projects/${project.id}/kanban`} className="btn-secondary text-xs py-1.5 px-3 flex-1 text-center">
          Kanban
        </Link>
      </div>
    </motion.div>
  )
}

function CreateProjectModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState({
    name: '', description: '', technical_spec: '',
    tech_stack: '', is_partially_implemented: false,
    existing_implementation_notes: '', priority: 'medium' as Project['priority'],
  })
  const [docParsing, setDocParsing] = useState(false)
  const [docFilename, setDocFilename] = useState('')

  const mutation = useMutation({
    mutationFn: (data: Partial<Project>) => projectsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      toast.success('Project created!')
      onClose()
    },
  })

  const handleDocFile = async (file: File) => {
    setDocParsing(true)
    setDocFilename(file.name)
    try {
      const res = await projectsApi.parseDocument(file)
      const text: string = (res as any).data?.text || ''
      if (!text.trim()) {
        toast.error('No text could be extracted from the file.')
        return
      }
      setForm((f) => ({ ...f, technical_spec: text }))
      toast.success(`Text extracted from ${file.name}`)
    } catch {
      toast.error('Failed to parse document.')
    } finally {
      setDocParsing(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    mutation.mutate({
      ...form,
      tech_stack: form.tech_stack.split(',').map((s) => s.trim()).filter(Boolean),
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
        className="glass-card p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-slate-100">New Project</h2>
          <button onClick={onClose} className="btn-ghost p-2"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">Project Name *</label>
            <input className="input-field" value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="My Awesome Project" required />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">Description</label>
            <textarea className="input-field h-20 resize-none" value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Brief project description..." />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-slate-300">
                Technical Specification / TZ
              </label>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={docParsing}
                className="flex items-center gap-1.5 text-xs text-brand-400 hover:text-brand-300 transition-colors disabled:opacity-50"
              >
                {docParsing
                  ? <><Loader2 size={13} className="animate-spin" /> Parsing…</>
                  : <><FileUp size={13} /> Upload DOCX / PDF</>
                }
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".docx,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) handleDocFile(file)
                  e.target.value = ''
                }}
              />
            </div>
            {docFilename && !docParsing && (
              <p className="text-xs text-emerald-400 mb-1.5 flex items-center gap-1">
                <FileUp size={11} /> Loaded from: {docFilename}
              </p>
            )}
            <textarea className="input-field h-40 resize-none font-mono text-sm" value={form.technical_spec}
              onChange={(e) => setForm((f) => ({ ...f, technical_spec: e.target.value }))}
              placeholder="Paste your full technical specification here, or upload a DOCX/PDF above…" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">Tech Stack</label>
              <input className="input-field" value={form.tech_stack}
                onChange={(e) => setForm((f) => ({ ...f, tech_stack: e.target.value }))}
                placeholder="React, Django, PostgreSQL" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">Priority</label>
              <select className="input-field" value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as Project['priority'] }))}>
                {['low', 'medium', 'high', 'critical'].map((p) => (
                  <option key={p} value={p} className="capitalize">{p}</option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 rounded border-slate-600 bg-surface-800 accent-brand-500"
              checked={form.is_partially_implemented}
              onChange={(e) => setForm((f) => ({ ...f, is_partially_implemented: e.target.checked }))} />
            <span className="text-sm text-slate-300">Project is partially implemented</span>
          </label>

          {form.is_partially_implemented && (
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">Existing Implementation Notes</label>
              <textarea className="input-field h-24 resize-none" value={form.existing_implementation_notes}
                onChange={(e) => setForm((f) => ({ ...f, existing_implementation_notes: e.target.value }))}
                placeholder="Describe what's already been implemented..." />
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1">
              {mutation.isPending ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  )
}

export default function ProjectsPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [showCreate, setShowCreate] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['projects', search, status],
    queryFn: () => projectsApi.list({
      ...(search && { search }),
      ...(status && { status }),
    }),
  })

  const projects = data?.data.results || []

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-100">Projects</h1>
          <p className="text-slate-400 mt-1">{data?.data.count || 0} total projects</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} /> New Project
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-6">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input className="input-field pl-10" value={search}
            onChange={(e) => setSearch(e.target.value)} placeholder="Search projects..." />
        </div>
        <select className="input-field w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUS_OPTS.map((s) => (
            <option key={s} value={s}>{s ? s.replace('_', ' ') : 'All Status'}</option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card p-5 h-48 skeleton" />
          ))}
        </div>
      ) : (
        <AnimatePresence mode="popLayout">
          <motion.div layout className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((project: Project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </motion.div>
        </AnimatePresence>
      )}

      {!isLoading && projects.length === 0 && (
        <div className="text-center py-20">
          <FolderKanban size={56} className="mx-auto text-slate-700 mb-4" />
          <h3 className="text-lg font-semibold text-slate-400 mb-2">No projects found</h3>
          <p className="text-slate-500 mb-6">Create your first project to get started</p>
          <button onClick={() => setShowCreate(true)} className="btn-primary">
            <Plus size={16} className="inline mr-2" />Create Project
          </button>
        </div>
      )}

      {showCreate && <CreateProjectModal onClose={() => setShowCreate(false)} />}
    </div>
  )
}
