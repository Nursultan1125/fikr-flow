import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Mic, Upload, RefreshCw, CheckCircle, Clock,
  FileAudio, Loader, Cpu, Cloud, ChevronDown,
  Languages, Timer, Layers,
} from 'lucide-react'
import { audioApi } from '../api/analysis'
import { projectsApi } from '../api/projects'
import toast from 'react-hot-toast'
import type { AudioFile } from '../types'
import { clsx } from 'clsx'

type Engine = 'whisper' | 'gemini'

const STATUS_META: Record<string, { label: string; color: string; pulse?: boolean }> = {
  uploaded:   { label: 'Uploaded',         color: '#64748b' },
  processing: { label: 'Transcribing…',    color: '#f59e0b', pulse: true },
  transcribed:{ label: 'Transcribed',      color: '#6366f1' },
  extracting: { label: 'Extracting tasks…',color: '#8b5cf6', pulse: true },
  completed:  { label: 'Completed',        color: '#10b981' },
  failed:     { label: 'Failed',           color: '#ef4444' },
}

const WHISPER_MODELS = [
  { value: 'tiny',     label: 'Tiny',      note: '39M · ~1GB RAM · fastest' },
  { value: 'base',     label: 'Base',      note: '74M · ~1GB RAM · fast' },
  { value: 'small',    label: 'Small',     note: '244M · ~2GB RAM · recommended' },
  { value: 'medium',   label: 'Medium',    note: '769M · ~5GB RAM · better quality' },
  { value: 'large-v3', label: 'Large v3',  note: '1.5B · ~10GB RAM · best quality' },
]

function EngineSelector({ value, onChange }: { value: Engine; onChange: (e: Engine) => void }) {
  return (
    <div className="flex gap-2">
      {([
        { id: 'whisper' as Engine, icon: Cpu,   label: 'Whisper (local)',  sub: 'Offline · No API key' },
        { id: 'gemini'  as Engine, icon: Cloud, label: 'Gemini (cloud)',   sub: 'Requires API key' },
      ] as const).map(({ id, icon: Icon, label, sub }) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={clsx(
            'flex items-center gap-2.5 px-4 py-3 rounded-xl border transition-all flex-1',
            value === id
              ? 'border-brand-500/50 bg-brand-900/20 text-brand-300'
              : 'border-slate-700 bg-surface-800/40 text-slate-400 hover:border-slate-600',
          )}
        >
          <Icon size={16} className="flex-shrink-0" />
          <div className="text-left">
            <p className="text-sm font-medium leading-none">{label}</p>
            <p className="text-xs opacity-60 mt-0.5">{sub}</p>
          </div>
        </button>
      ))}
    </div>
  )
}

function WhisperModelPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const current = WHISPER_MODELS.find(m => m.value === value) || WHISPER_MODELS[2]

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="input-field flex items-center justify-between text-sm"
      >
        <span>
          <span className="font-medium text-slate-200">{current.label}</span>
          <span className="text-slate-500 ml-2">{current.note}</span>
        </span>
        <ChevronDown size={14} className={clsx('transition-transform', open && 'rotate-180')} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute z-20 mt-1 w-full glass-card py-1 shadow-xl"
          >
            {WHISPER_MODELS.map(m => (
              <button
                key={m.value}
                onClick={() => { onChange(m.value); setOpen(false) }}
                className={clsx(
                  'w-full px-4 py-2.5 flex items-center justify-between hover:bg-surface-700 transition-colors text-sm',
                  value === m.value && 'text-brand-300',
                )}
              >
                <span className="font-medium">{m.label}</span>
                <span className="text-xs text-slate-500">{m.note}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function AudioPage() {
  const { id: projectId } = useParams<{ id: string }>()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState<AudioFile | null>(null)
  const [engine, setEngine] = useState<Engine>('whisper')
  const [whisperModel, setWhisperModel] = useState('small')

  const { data: projectData } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId!),
  })

  const { data: audioListData, isLoading } = useQuery({
    queryKey: ['audio', projectId],
    queryFn: () => audioApi.list({ project: projectId! }),
    refetchInterval: (data) => {
      const items = (data as any)?.data?.results || []
      const hasActive = items.some((a: AudioFile) =>
        ['uploaded', 'processing', 'extracting', 'transcribed'].includes(a.processing_status)
      )
      return hasActive ? 4000 : false
    },
  })

  // Keep selectedFile in sync with latest list data
  const audioFiles: AudioFile[] = (audioListData as any)?.data?.results || []
  const syncedSelected = selectedFile
    ? audioFiles.find(a => a.id === selectedFile.id) || selectedFile
    : null

  const uploadMutation = useMutation({
    mutationFn: (formData: FormData) => audioApi.upload(formData),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['audio', projectId] })
      setSelectedFile((res as any).data)
      toast.success(`Upload started — transcribing with ${engine === 'whisper' ? 'Whisper' : 'Gemini'}…`)
    },
  })

  const reprocessMutation = useMutation({
    mutationFn: ({ id, eng }: { id: string; eng: string }) =>
      audioApi.reprocess(id, { engine: eng }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['audio', projectId] })
      toast.success('Reprocessing started!')
    },
  })

  const handleFileUpload = (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('project', projectId!)
    formData.append('meeting_title', file.name.replace(/\.[^/.]+$/, ''))
    formData.append('auto_create_tasks', 'true')
    formData.append('engine', engine)
    uploadMutation.mutate(formData)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFileUpload(file)
  }

  const fmtDuration = (s: number | null) => {
    if (!s) return ''
    const m = Math.floor(s / 60), sec = Math.floor(s % 60)
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  const fmtSize = (b: number | null) =>
    b ? `${(b / 1024 / 1024).toFixed(1)} MB` : ''

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Mic className="text-amber-400" size={24} /> Meeting Recordings
          </h1>
          <p className="text-slate-400 mt-1">
            {projectData?.data.name} — Upload audio to auto-extract tasks
          </p>
        </div>
      </div>

      {/* Upload zone */}
      <div className="glass-card p-6 mb-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-300">Upload Configuration</h3>

        {/* Engine selector */}
        <div>
          <p className="text-xs text-slate-500 mb-2">Transcription Engine</p>
          <EngineSelector value={engine} onChange={setEngine} />
        </div>

        {/* Whisper model picker (only for whisper) */}
        <AnimatePresence>
          {engine === 'whisper' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
            >
              <p className="text-xs text-slate-500 mb-2">Whisper Model</p>
              <WhisperModelPicker value={whisperModel} onChange={setWhisperModel} />
              <p className="text-xs text-slate-600 mt-1.5">
                Model is set globally in <code className="text-slate-500">.env → WHISPER_MODEL</code>.
                Larger models are more accurate but slower on CPU.
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Drop zone */}
        <div
          className={clsx(
            'border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer',
            dragging
              ? 'border-brand-500 bg-brand-900/10'
              : 'border-slate-700 hover:border-slate-600',
          )}
          onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onClick={() => fileRef.current?.click()}
        >
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            accept="audio/*,video/*,.mp3,.mp4,.wav,.m4a,.ogg,.webm,.flac"
            onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])}
          />
          {uploadMutation.isPending ? (
            <div>
              <Loader size={36} className="mx-auto text-brand-400 animate-spin mb-3" />
              <p className="text-slate-300 font-medium">Uploading…</p>
            </div>
          ) : (
            <div>
              <Upload size={36} className="mx-auto text-slate-600 mb-3" />
              <p className="text-slate-300 font-medium mb-1">
                Drop audio / video file here
              </p>
              <p className="text-slate-500 text-sm">
                MP3 · MP4 · WAV · M4A · OGG · FLAC · WEBM
              </p>
              <p className="text-slate-600 text-xs mt-2">
                {engine === 'whisper'
                  ? `Whisper (${whisperModel}) will transcribe locally — no data sent to cloud`
                  : 'Gemini will transcribe via API'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* List + Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* File list */}
        <div className="lg:col-span-2 space-y-2">
          {isLoading ? (
            Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-20 rounded-xl" />)
          ) : audioFiles.length === 0 ? (
            <div className="glass-card p-10 text-center">
              <FileAudio size={36} className="mx-auto text-slate-700 mb-2" />
              <p className="text-slate-500 text-sm">No recordings yet</p>
            </div>
          ) : (
            audioFiles.map((audio) => {
              const s = STATUS_META[audio.processing_status] || STATUS_META.uploaded
              const isActive = syncedSelected?.id === audio.id
              return (
                <motion.div
                  key={audio.id}
                  layout
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  className={clsx(
                    'glass-card-hover p-4 cursor-pointer transition-all',
                    isActive && 'border-brand-500/40 bg-brand-900/10',
                  )}
                  onClick={() => setSelectedFile(audio)}
                >
                  <div className="flex items-start gap-3">
                    {/* Icon */}
                    <div className="w-9 h-9 rounded-xl bg-amber-900/20 flex items-center justify-center flex-shrink-0">
                      <FileAudio size={16} className="text-amber-400" />
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-200 truncate">
                        {(audio as any).meeting_title || audio.original_filename}
                      </p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        {/* Status badge */}
                        <span
                          className="badge text-xs"
                          style={{
                            backgroundColor: `${s.color}20`,
                            color: s.color,
                            border: `1px solid ${s.color}40`,
                          }}
                        >
                          {s.pulse && <span className="inline-block w-1.5 h-1.5 rounded-full mr-1 animate-pulse" style={{ backgroundColor: s.color }} />}
                          {s.label}
                        </span>

                        {/* Engine badge */}
                        {(audio as any).transcription_engine && (
                          <span className="badge bg-slate-800 text-slate-400 text-xs gap-1">
                            {(audio as any).transcription_engine === 'whisper'
                              ? <Cpu size={9} />
                              : <Cloud size={9} />}
                            {(audio as any).whisper_model
                              ? `whisper/${(audio as any).whisper_model}`
                              : (audio as any).transcription_engine}
                          </span>
                        )}

                        {/* Language */}
                        {(audio as any).detected_language && (
                          <span className="badge bg-slate-800 text-slate-400 text-xs gap-1">
                            <Languages size={9} />
                            {(audio as any).detected_language.toUpperCase()}
                          </span>
                        )}
                      </div>

                      {/* Duration + size */}
                      <div className="flex items-center gap-3 mt-1">
                        {audio.duration_seconds && (
                          <span className="text-xs text-slate-600 flex items-center gap-1">
                            <Timer size={10} /> {fmtDuration(audio.duration_seconds)}
                          </span>
                        )}
                        {audio.file_size_bytes && (
                          <span className="text-xs text-slate-600">{fmtSize(audio.file_size_bytes)}</span>
                        )}
                      </div>
                    </div>

                    {/* Reprocess */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        reprocessMutation.mutate({ id: audio.id, eng: (audio as any).transcription_engine || 'whisper' })
                      }}
                      className="p-1.5 hover:bg-surface-700 rounded-lg text-slate-600 hover:text-slate-300 transition-colors flex-shrink-0"
                      title="Reprocess"
                    >
                      <RefreshCw size={13} />
                    </button>
                  </div>
                </motion.div>
              )
            })
          )}
        </div>

        {/* Detail panel */}
        <div className="lg:col-span-3">
          <AnimatePresence mode="wait">
            {syncedSelected ? (
              <motion.div
                key={syncedSelected.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="glass-card p-5 space-y-5"
              >
                {/* Title + meta */}
                <div>
                  <h3 className="font-semibold text-slate-100 text-base mb-2">
                    {(syncedSelected as any).meeting_title || syncedSelected.original_filename}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {(syncedSelected as any).transcription_engine && (
                      <span className="badge bg-slate-800 text-slate-300 text-xs gap-1 py-1">
                        {(syncedSelected as any).transcription_engine === 'whisper'
                          ? <Cpu size={11} />
                          : <Cloud size={11} />}
                        {(syncedSelected as any).transcription_engine === 'whisper'
                          ? `Whisper · ${(syncedSelected as any).whisper_model || 'small'}`
                          : 'Gemini Cloud'}
                      </span>
                    )}
                    {(syncedSelected as any).detected_language && (
                      <span className="badge bg-slate-800 text-slate-300 text-xs gap-1 py-1">
                        <Languages size={11} />
                        Language: {(syncedSelected as any).detected_language.toUpperCase()}
                      </span>
                    )}
                    {syncedSelected.duration_seconds && (
                      <span className="badge bg-slate-800 text-slate-300 text-xs gap-1 py-1">
                        <Timer size={11} /> {fmtDuration(syncedSelected.duration_seconds)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Status progress */}
                {['processing', 'extracting'].includes(syncedSelected.processing_status) && (
                  <div className="flex items-center gap-3 py-3 px-4 rounded-xl bg-amber-900/10 border border-amber-700/20">
                    <div className="w-5 h-5 border-2 border-amber-500/30 border-t-amber-500 rounded-full animate-spin flex-shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-amber-300">
                        {STATUS_META[syncedSelected.processing_status].label}
                      </p>
                      <p className="text-xs text-amber-600 mt-0.5">
                        {syncedSelected.processing_status === 'processing'
                          ? 'Whisper is transcribing audio locally…'
                          : 'Gemini is extracting tasks from transcript…'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Transcript */}
                {syncedSelected.transcript && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        Transcript
                      </p>
                      <span className="text-xs text-slate-600">
                        {syncedSelected.transcript.length.toLocaleString()} chars
                      </span>
                    </div>
                    <div className="bg-surface-900/60 rounded-xl p-4 max-h-64 overflow-y-auto">
                      <pre className="text-sm text-slate-300 whitespace-pre-wrap font-mono leading-relaxed text-xs">
                        {syncedSelected.transcript}
                      </pre>
                    </div>
                  </div>
                )}

                {/* Extracted tasks */}
                {syncedSelected.extracted_tasks_data &&
                  Object.keys(syncedSelected.extracted_tasks_data).length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                      Extracted Tasks
                    </p>

                    {(syncedSelected.extracted_tasks_data as any).meeting_summary && (
                      <p className="text-sm text-slate-400 italic mb-3 px-3 border-l-2 border-brand-700">
                        "{(syncedSelected.extracted_tasks_data as any).meeting_summary}"
                      </p>
                    )}

                    <div className="space-y-3">
                      {((syncedSelected.extracted_tasks_data as any).epics || []).map(
                        (epic: any, i: number) => (
                          <div key={i} className="bg-surface-800/50 rounded-xl p-4">
                            <p className="text-sm font-semibold text-brand-300 flex items-center gap-2 mb-2">
                              <Layers size={13} /> {epic.title}
                            </p>
                            <div className="space-y-2 pl-5">
                              {(epic.tasks || []).map((task: any, j: number) => (
                                <div key={j}>
                                  <div className="flex items-start gap-2">
                                    <div className="w-1.5 h-1.5 rounded-full bg-brand-500 mt-1.5 flex-shrink-0" />
                                    <div>
                                      <p className="text-sm text-slate-200 font-medium">{task.title}</p>
                                      {task.description && (
                                        <p className="text-xs text-slate-500 mt-0.5">{task.description}</p>
                                      )}
                                      {task.estimated_hours > 0 && (
                                        <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">
                                          <Timer size={9} /> {task.estimated_hours}h
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ),
                      )}
                    </div>

                    {/* Action items */}
                    {((syncedSelected.extracted_tasks_data as any).action_items || []).length > 0 && (
                      <div className="mt-3">
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                          Action Items
                        </p>
                        <div className="space-y-1.5">
                          {(syncedSelected.extracted_tasks_data as any).action_items.map(
                            (item: any, i: number) => (
                              <div key={i} className="flex items-start gap-2 text-sm">
                                <CheckCircle size={13} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                                <p className="text-slate-300">
                                  <span className="text-brand-400 font-medium">{item.owner}: </span>
                                  {item.action}
                                  {item.deadline && (
                                    <span className="text-slate-500 ml-2">· {item.deadline}</span>
                                  )}
                                </p>
                              </div>
                            ),
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Error */}
                {syncedSelected.processing_status === 'failed' && (
                  <div className="py-4 border border-red-800/30 rounded-xl px-4">
                    <p className="text-red-400 text-sm font-medium mb-1">Processing failed</p>
                    <p className="text-red-500/70 text-xs">
                      {(syncedSelected as any).error_message || 'Unknown error'}
                    </p>
                    <button
                      onClick={() => reprocessMutation.mutate({
                        id: syncedSelected.id,
                        eng: (syncedSelected as any).transcription_engine || 'whisper',
                      })}
                      className="btn-secondary text-xs mt-3"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {/* Idle — no transcript yet */}
                {!syncedSelected.transcript &&
                  !['processing', 'extracting', 'failed'].includes(syncedSelected.processing_status) && (
                  <div className="text-center py-8">
                    <Clock size={32} className="mx-auto text-slate-700 mb-2 animate-pulse" />
                    <p className="text-slate-500 text-sm">Waiting for transcription…</p>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="glass-card p-10 text-center flex items-center justify-center h-full min-h-64"
              >
                <div>
                  <Mic size={40} className="mx-auto text-slate-700 mb-3" />
                  <p className="text-slate-500 text-sm">Select a recording to view details</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
