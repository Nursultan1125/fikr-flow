import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Settings, Save } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { authApi } from '../api/analysis'
import toast from 'react-hot-toast'

export default function SettingsPage() {
  const { user, setUser } = useAuthStore()
  const [form, setForm] = useState({
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    bio: user?.bio || '',
    hourly_rate: user?.hourly_rate || '',
    skills: (user?.skills || []).join(', '),
    timezone: user?.timezone || 'UTC',
  })

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => authApi.updateMe(data),
    onSuccess: async () => {
      const { data: updated } = await authApi.me()
      setUser(updated)
      toast.success('Profile updated!')
    },
  })

  const handleSave = () => {
    updateMutation.mutate({
      ...form,
      skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
      hourly_rate: form.hourly_rate || null,
    })
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
          <Settings size={22} className="text-brand-400" /> Settings
        </h1>
        <p className="text-slate-400 mt-1">Manage your profile and preferences</p>
      </div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
        className="glass-card p-6 space-y-5">
        <div className="flex items-center gap-4 pb-4 border-b border-slate-800">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-purple-600 flex items-center justify-center text-white text-2xl font-bold shadow-glow">
            {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div>
            <h3 className="text-lg font-semibold text-slate-100">{user?.full_name || user?.username}</h3>
            <p className="text-sm text-slate-400">{user?.email}</p>
            <span className="badge bg-brand-900/30 text-brand-400 border border-brand-700/30 text-xs capitalize mt-1">
              {user?.role}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">First Name</label>
            <input className="input-field" value={form.first_name}
              onChange={(e) => setForm((f) => ({ ...f, first_name: e.target.value }))} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">Last Name</label>
            <input className="input-field" value={form.last_name}
              onChange={(e) => setForm((f) => ({ ...f, last_name: e.target.value }))} />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Bio</label>
          <textarea className="input-field h-20 resize-none" value={form.bio}
            onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
            placeholder="Tell us about yourself..." />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">Hourly Rate (USD)</label>
            <input type="number" className="input-field" value={form.hourly_rate}
              onChange={(e) => setForm((f) => ({ ...f, hourly_rate: e.target.value }))}
              placeholder="50" min="0" step="5" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">Timezone</label>
            <input className="input-field" value={form.timezone}
              onChange={(e) => setForm((f) => ({ ...f, timezone: e.target.value }))}
              placeholder="UTC, America/New_York..." />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">Skills</label>
          <input className="input-field" value={form.skills}
            onChange={(e) => setForm((f) => ({ ...f, skills: e.target.value }))}
            placeholder="React, Django, PostgreSQL, Docker" />
          <p className="text-xs text-slate-500 mt-1">Comma-separated</p>
        </div>

        <button
          onClick={handleSave}
          disabled={updateMutation.isPending}
          className="btn-primary flex items-center gap-2"
        >
          <Save size={15} />
          {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
        </button>
      </motion.div>
    </div>
  )
}
