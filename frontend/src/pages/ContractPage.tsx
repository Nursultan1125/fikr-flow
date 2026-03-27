import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { motion } from 'framer-motion'
import { FileText, Plus, RefreshCw, CheckCircle, Edit3, Save, Shield } from 'lucide-react'
import { contractsApi } from '../api/analysis'
import { projectsApi } from '../api/projects'
import ReactMarkdown from 'react-markdown'
import toast from 'react-hot-toast'
import type { Contract } from '../types'

const STATUS_COLORS: Record<string, string> = {
  draft: '#64748b', pending_review: '#f59e0b', approved: '#6366f1',
  signed: '#10b981', rejected: '#ef4444', failed: '#dc2626',
}

export default function ContractPage() {
  const { id: projectId } = useParams<{ id: string }>()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [editContent, setEditContent] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [createForm, setCreateForm] = useState({
    client_name: '', client_email: '', client_company: '',
    developer_name: '', developer_email: '', developer_company: '',
  })

  const { data: projectData } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId!),
  })

  const { data: contractsData, isLoading } = useQuery({
    queryKey: ['contracts', projectId],
    queryFn: () => contractsApi.list({ project: projectId! }),
    refetchInterval: (data) => {
      const c = (data as any)?.data?.results?.[0]
      return c?.status === 'draft' && !c?.content ? 5000 : false
    },
  })

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => contractsApi.create({ ...data, project: projectId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contracts', projectId] })
      toast.success('Contract generation started!')
      setShowCreate(false)
    },
  })

  const regenMutation = useMutation({
    mutationFn: (id: string) => contractsApi.regenerate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contracts', projectId] })
      toast.success('Regenerating contract...')
    },
  })

  const saveMutation = useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) => contractsApi.edit(id, content),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contracts', projectId] })
      toast.success('Saved!')
      setEditing(false)
    },
  })

  const signClientMutation = useMutation({
    mutationFn: (id: string) => contractsApi.signClient(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contracts', projectId] })
      toast.success('Signed as client!')
    },
  })

  const signDevMutation = useMutation({
    mutationFn: (id: string) => contractsApi.signDeveloper(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contracts', projectId] })
      toast.success('Signed as developer!')
    },
  })

  const contracts: Contract[] = (contractsData as any)?.data?.results || []
  const contract = contracts[0]

  const startEditing = () => {
    setEditContent(contract?.content || '')
    setEditing(true)
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <FileText className="text-emerald-400" size={24} /> Контракт
          </h1>
          <p className="text-slate-400 mt-1">{projectData?.data.name}</p>
          <div className="flex items-center gap-1.5 mt-2">
            <Shield size={12} className="text-emerald-400" />
            <span className="text-xs text-emerald-400/80">Соответствует ГК Кыргызской Республики</span>
          </div>
        </div>

        {!contract ? (
          <button onClick={() => setShowCreate(true)} className="btn-primary flex items-center gap-2">
            <Plus size={15} /> Создать контракт
          </button>
        ) : (
          <div className="flex gap-2">
            <button onClick={() => regenMutation.mutate(contract.id)}
              disabled={regenMutation.isPending}
              className="btn-secondary flex items-center gap-2 text-sm">
              <RefreshCw size={14} className={regenMutation.isPending ? 'animate-spin' : ''} />
              Regenerate
            </button>
            {!editing ? (
              <button onClick={startEditing} className="btn-secondary flex items-center gap-2 text-sm">
                <Edit3 size={14} /> Edit
              </button>
            ) : (
              <button
                onClick={() => saveMutation.mutate({ id: contract.id, content: editContent })}
                disabled={saveMutation.isPending}
                className="btn-primary flex items-center gap-2 text-sm">
                <Save size={14} /> Save
              </button>
            )}
          </div>
        )}
      </div>

      {/* Create form modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
            className="glass-card p-6 w-full max-w-lg">
            <h3 className="font-semibold text-slate-100 mb-1">Стороны договора</h3>
            <p className="text-xs text-emerald-400/70 mb-4 flex items-center gap-1">
              <Shield size={11} /> Договор составляется по нормам ГК Кыргызской Республики
            </p>
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Заказчик</p>
                <div className="space-y-2">
                  <input className="input-field" placeholder="ФИО заказчика"
                    value={createForm.client_name} onChange={(e) => setCreateForm((f) => ({ ...f, client_name: e.target.value }))} />
                  <input className="input-field" type="email" placeholder="Email заказчика"
                    value={createForm.client_email} onChange={(e) => setCreateForm((f) => ({ ...f, client_email: e.target.value }))} />
                  <input className="input-field" placeholder="Компания / организация"
                    value={createForm.client_company} onChange={(e) => setCreateForm((f) => ({ ...f, client_company: e.target.value }))} />
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Исполнитель / Подрядчик</p>
                <div className="space-y-2">
                  <input className="input-field" placeholder="ФИО разработчика"
                    value={createForm.developer_name} onChange={(e) => setCreateForm((f) => ({ ...f, developer_name: e.target.value }))} />
                  <input className="input-field" type="email" placeholder="Email разработчика"
                    value={createForm.developer_email} onChange={(e) => setCreateForm((f) => ({ ...f, developer_email: e.target.value }))} />
                  <input className="input-field" placeholder="Наименование компании"
                    value={createForm.developer_company} onChange={(e) => setCreateForm((f) => ({ ...f, developer_company: e.target.value }))} />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowCreate(false)} className="btn-secondary flex-1">Отмена</button>
                <button onClick={() => createMutation.mutate(createForm as unknown as Record<string, unknown>)}
                  disabled={createMutation.isPending} className="btn-primary flex-1">
                  {createMutation.isPending ? 'Генерирую...' : 'Создать контракт AI'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => <div key={i} className="skeleton h-32" />)}
        </div>
      ) : !contract ? (
        <div className="glass-card p-16 text-center">
          <FileText size={56} className="mx-auto text-slate-700 mb-4" />
          <h3 className="text-lg font-semibold text-slate-400 mb-2">Контракт не создан</h3>
          <p className="text-slate-500 mb-2">Создайте контракт на основе AI-анализа проекта</p>
          <p className="text-xs text-emerald-400/60 mb-6 flex items-center justify-center gap-1">
            <Shield size={11} /> Соответствует нормам ГК Кыргызской Республики
          </p>
          <button onClick={() => setShowCreate(true)} className="btn-primary">Создать контракт</button>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
          {/* Status bar */}
          <div className="glass-card p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="badge capitalize text-sm py-1 px-3"
                style={{
                  backgroundColor: `${STATUS_COLORS[contract.status]}20`,
                  color: STATUS_COLORS[contract.status],
                  border: `1px solid ${STATUS_COLORS[contract.status]}40`,
                }}>
                {contract.status.replace('_', ' ')}
              </span>
              <span className="text-sm text-slate-400">v{contract.version}</span>
              <span className="text-sm text-slate-500">{new Date(contract.updated_at).toLocaleDateString()}</span>
            </div>

            <div className="flex gap-2">
              {!contract.client_signed_at && (
                <button onClick={() => signClientMutation.mutate(contract.id)}
                  disabled={signClientMutation.isPending}
                  className="btn-secondary text-xs py-1.5 flex items-center gap-1.5">
                  <CheckCircle size={12} /> Подписать как заказчик
                </button>
              )}
              {!contract.developer_signed_at && (
                <button onClick={() => signDevMutation.mutate(contract.id)}
                  disabled={signDevMutation.isPending}
                  className="btn-secondary text-xs py-1.5 flex items-center gap-1.5">
                  <CheckCircle size={12} /> Подписать как исполнитель
                </button>
              )}
            </div>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-4">
            <div className={`glass-card p-4 ${contract.client_signed_at ? 'border-emerald-700/30' : ''}`}>
              <p className="text-xs text-slate-500 mb-1">Подпись заказчика</p>
              <p className="text-sm font-medium text-slate-200">{contract.client_name || '—'}</p>
              {contract.client_signed_at ? (
                <p className="text-xs text-emerald-400 mt-1 flex items-center gap-1">
                  <CheckCircle size={11} /> Подписано {new Date(contract.client_signed_at).toLocaleDateString('ru-RU')}
                </p>
              ) : (
                <p className="text-xs text-slate-500 mt-1">Не подписано</p>
              )}
            </div>
            <div className={`glass-card p-4 ${contract.developer_signed_at ? 'border-emerald-700/30' : ''}`}>
              <p className="text-xs text-slate-500 mb-1">Подпись исполнителя</p>
              <p className="text-sm font-medium text-slate-200">{contract.developer_name || '—'}</p>
              {contract.developer_signed_at ? (
                <p className="text-xs text-emerald-400 mt-1 flex items-center gap-1">
                  <CheckCircle size={11} /> Подписано {new Date(contract.developer_signed_at).toLocaleDateString('ru-RU')}
                </p>
              ) : (
                <p className="text-xs text-slate-500 mt-1">Не подписано</p>
              )}
            </div>
          </div>

          {/* Contract content */}
          {contract.content ? (
            <div className="glass-card p-6">
              {editing ? (
                <textarea
                  className="input-field font-mono text-sm h-[600px] resize-none"
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                />
              ) : (
                <div className="prose prose-invert prose-sm max-w-none prose-headings:text-slate-200 prose-p:text-slate-400 prose-strong:text-slate-200">
                  <ReactMarkdown>{contract.content}</ReactMarkdown>
                </div>
              )}
            </div>
          ) : (
            <div className="glass-card p-10 text-center">
              <div className="w-10 h-10 border-3 border-brand-500/30 border-t-brand-500 rounded-full animate-spin mx-auto mb-3" />
              <p className="text-slate-400">Generating contract content with AI...</p>
            </div>
          )}
        </motion.div>
      )}
    </div>
  )
}
