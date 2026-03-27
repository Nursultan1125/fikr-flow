import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Mic, Upload, RefreshCw, CheckCircle, Clock,
  FileAudio, Loader, Cpu, Cloud, ChevronDown,
  Languages, Timer, Layers, Play, Pause, Volume2, SkipBack,
} from 'lucide-react'
import { audioApi } from '../api/analysis'
import { projectsApi } from '../api/projects'
import toast from 'react-hot-toast'
import type { AudioFile, TranscriptSegment } from '../types'
import { clsx } from 'clsx'

type Engine = 'whisper' | 'gemini'

const STATUS_META: Record<string, { label: string; color: string; pulse?: boolean }> = {
  uploaded:    { label: 'Загружен',           color: '#64748b' },
  processing:  { label: 'Транскрибирую…',    color: '#f59e0b', pulse: true },
  transcribed: { label: 'Транскрибирован',   color: '#6366f1' },
  extracting:  { label: 'Извлекаю задачи…',  color: '#8b5cf6', pulse: true },
  completed:   { label: 'Готово',             color: '#10b981' },
  failed:      { label: 'Ошибка',            color: '#ef4444' },
}

const WHISPER_MODELS = [
  { value: 'tiny',     label: 'Tiny',      note: '39M · ~1GB · быстрее всего' },
  { value: 'base',     label: 'Base',      note: '74M · ~1GB · быстро' },
  { value: 'small',    label: 'Small',     note: '244M · ~2GB · рекомендован' },
  { value: 'medium',   label: 'Medium',    note: '769M · ~5GB · лучше качество' },
  { value: 'large-v3', label: 'Large v3',  note: '1.5B · ~10GB · максимальное качество' },
]

function fmtTime(s: number) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function fmtSize(b: number | null) {
  return b ? `${(b / 1024 / 1024).toFixed(1)} МБ` : ''
}

// ─── Audio Player ─────────────────────────────────────────────────────────────
function AudioPlayer({ audioUrl, segments }: { audioUrl: string; segments: TranscriptSegment[] }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [activeSegIdx, setActiveSegIdx] = useState(-1)

  const toggle = () => {
    if (!audioRef.current) return
    if (playing) { audioRef.current.pause() } else { audioRef.current.play() }
    setPlaying(!playing)
  }

  const handleTimeUpdate = () => {
    if (!audioRef.current) return
    const t = audioRef.current.currentTime
    setCurrentTime(t)
    const idx = segments.findIndex(seg => t >= seg.start && t <= seg.end)
    setActiveSegIdx(idx)
  }

  const seekTo = (t: number) => {
    if (!audioRef.current) return
    audioRef.current.currentTime = t
    setCurrentTime(t)
    if (!playing) { audioRef.current.play(); setPlaying(true) }
  }

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0

  return (
    <div className="space-y-4">
      <audio
        ref={audioRef}
        src={audioUrl}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onEnded={() => setPlaying(false)}
        className="hidden"
      />

      {/* Controls */}
      <div className="bg-slate-900/60 rounded-2xl p-4">
        <div className="flex items-center gap-3 mb-3">
          <button
            onClick={() => seekTo(0)}
            className="p-2 hover:bg-slate-700 rounded-xl text-slate-400 hover:text-slate-200 transition-colors"
          >
            <SkipBack size={16} />
          </button>
          <button
            onClick={toggle}
            className="w-10 h-10 bg-brand-600 hover:bg-brand-500 rounded-xl flex items-center justify-center text-white transition-colors"
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <Volume2 size={16} className="text-slate-500" />
          <div className="flex-1">
            <div className="text-xs text-slate-400 flex justify-between mb-1">
              <span>{fmtTime(currentTime)}</span>
              <span>{fmtTime(duration)}</span>
            </div>
            <div
              className="h-2 bg-slate-700 rounded-full cursor-pointer relative"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                const pct = (e.clientX - rect.left) / rect.width
                seekTo(pct * duration)
              }}
            >
              <div
                className="h-full bg-brand-500 rounded-full transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Segments */}
      {segments.length > 0 && (
        <div className="max-h-72 overflow-y-auto space-y-1 pr-1">
          <p className="text-xs text-slate-500 uppercase tracking-wider mb-2 font-semibold">Транскрипция по времени</p>
          {segments.map((seg, i) => (
            <button
              key={i}
              onClick={() => seekTo(seg.start)}
              className={clsx(
                'w-full text-left px-3 py-2 rounded-xl transition-colors flex gap-3 items-start',
                activeSegIdx === i
                  ? 'bg-brand-900/30 border border-brand-700/30'
                  : 'hover:bg-slate-800/50',
              )}
            >
              <span className="text-xs text-brand-400 font-mono mt-0.5 flex-shrink-0 w-10">
                {fmtTime(seg.start)}
              </span>
              <span className={clsx(
                'text-sm leading-relaxed',
                activeSegIdx === i ? 'text-slate-100' : 'text-slate-400',
              )}>
                {seg.speaker ? <span className="text-brand-300 font-medium">[{seg.speaker}] </span> : null}
                {seg.text}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Plain transcript when no segments */}
      {segments.length === 0 && (
        <div />
      )}
    </div>
  )
}

// ─── Selectors ────────────────────────────────────────────────────────────────
function EngineSelector({ value, onChange }: { value: Engine; onChange: (e: Engine) => void }) {
  return (
    <div className="flex gap-2">
      {([
        { id: 'whisper' as Engine, icon: Cpu,   label: 'Whisper (локально)',  sub: 'Без API ключа · приватно' },
        { id: 'gemini'  as Engine, icon: Cloud, label: 'Gemini (облако)',     sub: 'Требует API ключ' },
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
        className="input-field flex items-center justify-between text-sm w-full"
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
            initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            className="absolute z-20 mt-1 w-full glass-card py-1 shadow-xl"
          >
            {WHISPER_MODELS.map(m => (
              <button key={m.value} onClick={() => { onChange(m.value); setOpen(false) }}
                className={clsx(
                  'w-full px-4 py-2.5 flex items-center justify-between hover:bg-surface-700 transition-colors text-sm',
                  value === m.value && 'text-brand-300',
                )}>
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

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function AudioPage() {
  const { id: projectId } = useParams<{ id: string }>()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState<AudioFile | null>(null)
  const [engine, setEngine] = useState<Engine>('whisper')
  const [whisperModel, setWhisperModel] = useState('small')
  const [showFullTranscript, setShowFullTranscript] = useState(false)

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

  const audioFiles: AudioFile[] = (audioListData as any)?.data?.results || []
  const syncedSelected = selectedFile
    ? audioFiles.find(a => a.id === selectedFile.id) || selectedFile
    : null

  const uploadMutation = useMutation({
    mutationFn: (formData: FormData) => audioApi.upload(formData),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['audio', projectId] })
      setSelectedFile((res as any).data)
      toast.success(`Загрузка начата — транскрибирую через ${engine === 'whisper' ? 'Whisper' : 'Gemini'}…`)
    },
  })

  const reprocessMutation = useMutation({
    mutationFn: ({ id, eng }: { id: string; eng: string }) =>
      audioApi.reprocess(id, { engine: eng }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['audio', projectId] })
      toast.success('Повторная обработка запущена!')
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
    e.preventDefault(); setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFileUpload(file)
  }

  // Build full audio URL
  const getAudioUrl = (af: AudioFile) => {
    const fileUrl = (af as any).file as string
    if (!fileUrl) return ''
    if (fileUrl.startsWith('http')) return fileUrl
    return `${window.location.origin}${fileUrl}`
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Mic className="text-amber-400" size={24} /> Аудиозаписи встреч
          </h1>
          <p className="text-slate-400 mt-1">
            {projectData?.data.name} — загрузите аудио для автоматического извлечения задач
          </p>
        </div>
      </div>

      {/* Upload zone */}
      <div className="glass-card p-6 mb-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-300">Настройки загрузки</h3>
        <div>
          <p className="text-xs text-slate-500 mb-2">Движок транскрибации</p>
          <EngineSelector value={engine} onChange={setEngine} />
        </div>
        <AnimatePresence>
          {engine === 'whisper' && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              <p className="text-xs text-slate-500 mb-2">Модель Whisper</p>
              <WhisperModelPicker value={whisperModel} onChange={setWhisperModel} />
              <p className="text-xs text-slate-600 mt-1.5">
                Модель задаётся в <code className="text-slate-500">.env → WHISPER_MODEL</code>.
                Крупные модели точнее, но медленнее на CPU.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
        <div
          className={clsx(
            'border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer',
            dragging ? 'border-brand-500 bg-brand-900/10' : 'border-slate-700 hover:border-slate-600',
          )}
          onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onClick={() => fileRef.current?.click()}
        >
          <input
            ref={fileRef} type="file" className="hidden"
            accept="audio/*,video/*,.mp3,.mp4,.wav,.m4a,.ogg,.webm,.flac"
            onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])}
          />
          {uploadMutation.isPending ? (
            <div>
              <Loader size={36} className="mx-auto text-brand-400 animate-spin mb-3" />
              <p className="text-slate-300 font-medium">Загружаю…</p>
            </div>
          ) : (
            <div>
              <Upload size={36} className="mx-auto text-slate-600 mb-3" />
              <p className="text-slate-300 font-medium mb-1">Перетащите аудио/видео файл</p>
              <p className="text-slate-500 text-sm">MP3 · MP4 · WAV · M4A · OGG · FLAC · WEBM</p>
              <p className="text-slate-600 text-xs mt-2">
                {engine === 'whisper'
                  ? `Whisper (${whisperModel}) — локально, без отправки данных`
                  : 'Gemini — облачная транскрибация'}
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
              <p className="text-slate-500 text-sm">Нет записей</p>
            </div>
          ) : (
            audioFiles.map((audio) => {
              const s = STATUS_META[audio.processing_status] || STATUS_META.uploaded
              const isActive = syncedSelected?.id === audio.id
              return (
                <motion.div key={audio.id} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}
                  className={clsx('glass-card-hover p-4 cursor-pointer transition-all', isActive && 'border-brand-500/40 bg-brand-900/10')}
                  onClick={() => setSelectedFile(audio)}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-900/20 flex items-center justify-center flex-shrink-0">
                      <FileAudio size={16} className="text-amber-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-200 truncate">
                        {audio.meeting_title || audio.original_filename}
                      </p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <span className="badge text-xs"
                          style={{ backgroundColor: `${s.color}20`, color: s.color, border: `1px solid ${s.color}40` }}>
                          {s.pulse && <span className="inline-block w-1.5 h-1.5 rounded-full mr-1 animate-pulse" style={{ backgroundColor: s.color }} />}
                          {s.label}
                        </span>
                        {audio.transcription_engine && (
                          <span className="badge bg-slate-800 text-slate-400 text-xs gap-1">
                            {audio.transcription_engine === 'whisper' ? <Cpu size={9} /> : <Cloud size={9} />}
                            {audio.whisper_model ? `whisper/${audio.whisper_model}` : audio.transcription_engine}
                          </span>
                        )}
                        {audio.detected_language && (
                          <span className="badge bg-slate-800 text-slate-400 text-xs"><Languages size={9} className="mr-1" />{audio.detected_language.toUpperCase()}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1">
                        {audio.duration_seconds && (
                          <span className="text-xs text-slate-600 flex items-center gap-1"><Timer size={10} /> {fmtTime(audio.duration_seconds)}</span>
                        )}
                        {audio.file_size_bytes && <span className="text-xs text-slate-600">{fmtSize(audio.file_size_bytes)}</span>}
                      </div>
                    </div>
                    <button
                      onClick={(e) => { e.stopPropagation(); reprocessMutation.mutate({ id: audio.id, eng: audio.transcription_engine || 'whisper' }) }}
                      className="p-1.5 hover:bg-surface-700 rounded-lg text-slate-600 hover:text-slate-300 transition-colors flex-shrink-0"
                      title="Перезапустить"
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
              <motion.div key={syncedSelected.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="glass-card p-5 space-y-5"
              >
                {/* Title + meta */}
                <div>
                  <h3 className="font-semibold text-slate-100 text-base mb-2">
                    {syncedSelected.meeting_title || syncedSelected.original_filename}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {syncedSelected.transcription_engine && (
                      <span className="badge bg-slate-800 text-slate-300 text-xs gap-1 py-1">
                        {syncedSelected.transcription_engine === 'whisper' ? <Cpu size={11} /> : <Cloud size={11} />}
                        {syncedSelected.transcription_engine === 'whisper'
                          ? `Whisper · ${syncedSelected.whisper_model || 'small'}`
                          : 'Gemini Cloud'}
                      </span>
                    )}
                    {syncedSelected.detected_language && (
                      <span className="badge bg-slate-800 text-slate-300 text-xs gap-1 py-1">
                        <Languages size={11} /> Язык: {syncedSelected.detected_language.toUpperCase()}
                      </span>
                    )}
                    {syncedSelected.duration_seconds && (
                      <span className="badge bg-slate-800 text-slate-300 text-xs gap-1 py-1">
                        <Timer size={11} /> {fmtTime(syncedSelected.duration_seconds)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Processing spinner */}
                {['processing', 'extracting'].includes(syncedSelected.processing_status) && (
                  <div className="flex items-center gap-3 py-3 px-4 rounded-xl bg-amber-900/10 border border-amber-700/20">
                    <div className="w-5 h-5 border-2 border-amber-500/30 border-t-amber-500 rounded-full animate-spin flex-shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-amber-300">{STATUS_META[syncedSelected.processing_status].label}</p>
                      <p className="text-xs text-amber-600 mt-0.5">
                        {syncedSelected.processing_status === 'processing'
                          ? 'Whisper транскрибирует аудио локально…'
                          : 'Gemini извлекает задачи из транскрипции…'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Audio player */}
                {syncedSelected.transcript && (
                  <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                      Аудиоплеер
                    </p>
                    <AudioPlayer
                      audioUrl={getAudioUrl(syncedSelected)}
                      segments={syncedSelected.transcript_segments || []}
                    />
                  </div>
                )}

                {/* Full transcript toggle */}
                {syncedSelected.transcript && (syncedSelected.transcript_segments || []).length === 0 && (
                  <div>
                    <button
                      onClick={() => setShowFullTranscript(v => !v)}
                      className="flex items-center gap-2 text-xs text-brand-400 hover:text-brand-300 mb-2"
                    >
                      <ChevronDown size={13} className={clsx('transition-transform', showFullTranscript && 'rotate-180')} />
                      {showFullTranscript ? 'Скрыть транскрипцию' : 'Показать полную транскрипцию'}
                      <span className="text-slate-500 ml-1">({syncedSelected.transcript.length.toLocaleString()} символов)</span>
                    </button>
                    <AnimatePresence>
                      {showFullTranscript && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                          <div className="bg-surface-900/60 rounded-xl p-4 max-h-64 overflow-y-auto">
                            <pre className="text-xs text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
                              {syncedSelected.transcript}
                            </pre>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}

                {/* Extracted tasks */}
                {syncedSelected.extracted_tasks_data && Object.keys(syncedSelected.extracted_tasks_data).length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Извлечённые задачи</p>
                    {(syncedSelected.extracted_tasks_data as any).meeting_summary && (
                      <p className="text-sm text-slate-400 italic mb-3 px-3 border-l-2 border-brand-700">
                        "{(syncedSelected.extracted_tasks_data as any).meeting_summary}"
                      </p>
                    )}
                    <div className="space-y-3">
                      {((syncedSelected.extracted_tasks_data as any).epics || []).map((epic: any, i: number) => (
                        <div key={i} className="bg-surface-800/50 rounded-xl p-4">
                          <p className="text-sm font-semibold text-brand-300 flex items-center gap-2 mb-2">
                            <Layers size={13} /> {epic.title}
                          </p>
                          <div className="space-y-2 pl-5">
                            {(epic.tasks || []).map((task: any, j: number) => (
                              <div key={j} className="flex items-start gap-2">
                                <div className="w-1.5 h-1.5 rounded-full bg-brand-500 mt-1.5 flex-shrink-0" />
                                <div>
                                  <p className="text-sm text-slate-200 font-medium">{task.title}</p>
                                  {task.description && <p className="text-xs text-slate-500 mt-0.5">{task.description}</p>}
                                  {task.estimated_hours > 0 && (
                                    <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">
                                      <Timer size={9} /> {task.estimated_hours}ч
                                    </p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    {((syncedSelected.extracted_tasks_data as any).action_items || []).length > 0 && (
                      <div className="mt-3">
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Поручения</p>
                        <div className="space-y-1.5">
                          {(syncedSelected.extracted_tasks_data as any).action_items.map((item: any, i: number) => (
                            <div key={i} className="flex items-start gap-2 text-sm">
                              <CheckCircle size={13} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                              <p className="text-slate-300">
                                <span className="text-brand-400 font-medium">{item.owner}: </span>
                                {item.action}
                                {item.deadline && <span className="text-slate-500 ml-2">· {item.deadline}</span>}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Error */}
                {syncedSelected.processing_status === 'failed' && (
                  <div className="py-4 border border-red-800/30 rounded-xl px-4">
                    <p className="text-red-400 text-sm font-medium mb-1">Ошибка обработки</p>
                    <p className="text-red-500/70 text-xs">{(syncedSelected as any).error_message || 'Неизвестная ошибка'}</p>
                    <button
                      onClick={() => reprocessMutation.mutate({ id: syncedSelected.id, eng: syncedSelected.transcription_engine || 'whisper' })}
                      className="btn-secondary text-xs mt-3"
                    >
                      Повторить
                    </button>
                  </div>
                )}

                {!syncedSelected.transcript && !['processing', 'extracting', 'failed'].includes(syncedSelected.processing_status) && (
                  <div className="text-center py-8">
                    <Clock size={32} className="mx-auto text-slate-700 mb-2 animate-pulse" />
                    <p className="text-slate-500 text-sm">Ожидание транскрибации…</p>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                className="glass-card p-10 text-center flex items-center justify-center h-full min-h-64"
              >
                <div>
                  <Mic size={40} className="mx-auto text-slate-700 mb-3" />
                  <p className="text-slate-500 text-sm">Выберите запись для просмотра</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
