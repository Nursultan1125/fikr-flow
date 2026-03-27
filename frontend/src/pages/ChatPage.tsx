import { useState, useRef, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { MessageSquare, Send, Trash2, Bot, User, Loader } from 'lucide-react'
import { chatApi } from '../api/chat'
import { projectsApi } from '../api/projects'
import toast from 'react-hot-toast'
import type { ChatMessage } from '../types'
import ReactMarkdown from 'react-markdown'

const QUICK_PROMPTS = [
  'Какова общая стоимость проекта?',
  'Какие риски у этого проекта?',
  'Сколько займёт разработка?',
  'Какой стек технологий рекомендуется?',
  'Разбей самую сложную задачу на подзадачи',
  'Составь краткое резюме для инвестора',
  'Какие задачи можно оптимизировать?',
  'Дай оценку в сторипоинтах',
]

function MessageBubble({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === 'user'
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}
    >
      {/* Avatar */}
      <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
        isUser ? 'bg-brand-600/30' : 'bg-emerald-900/30'
      }`}>
        {isUser ? <User size={14} className="text-brand-300" /> : <Bot size={14} className="text-emerald-300" />}
      </div>

      {/* Bubble */}
      <div className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm ${
        isUser
          ? 'bg-brand-600/20 border border-brand-700/30 text-slate-200 rounded-tr-sm'
          : 'bg-slate-800/60 border border-slate-700/50 text-slate-300 rounded-tl-sm'
      }`}>
        {isUser ? (
          <p className="whitespace-pre-wrap">{msg.content}</p>
        ) : (
          <div className="prose prose-invert prose-sm max-w-none prose-p:my-1 prose-ul:my-1 prose-li:my-0">
            <ReactMarkdown>{msg.content}</ReactMarkdown>
          </div>
        )}
        <p className={`text-xs mt-1.5 ${isUser ? 'text-brand-400/50 text-right' : 'text-slate-600'}`}>
          {new Date(msg.created_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>
    </motion.div>
  )
}

function TypingIndicator() {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
      <div className="w-8 h-8 rounded-xl bg-emerald-900/30 flex items-center justify-center flex-shrink-0">
        <Bot size={14} className="text-emerald-300" />
      </div>
      <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
        {[0, 1, 2].map(i => (
          <motion.div key={i} className="w-2 h-2 bg-slate-500 rounded-full"
            animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1, 0.8] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }} />
        ))}
      </div>
    </motion.div>
  )
}

export default function ChatPage() {
  const { id: projectId } = useParams<{ id: string }>()
  const queryClient = useQueryClient()
  const [input, setInput] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const { data: projectData } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId!),
  })

  const { data: chatData, isLoading } = useQuery({
    queryKey: ['chat', projectId],
    queryFn: () => chatApi.list(projectId!),
    enabled: !!projectId,
  })

  const messages: ChatMessage[] = (chatData as any)?.data || []

  const sendMutation = useMutation({
    mutationFn: (message: string) => chatApi.send(projectId!, message),
    onMutate: () => setIsTyping(true),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chat', projectId] })
      setInput('')
      setIsTyping(false)
    },
    onError: () => {
      setIsTyping(false)
      toast.error('Ошибка отправки сообщения')
    },
  })

  const clearMutation = useMutation({
    mutationFn: () => chatApi.clear(projectId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chat', projectId] })
      toast.success('История очищена')
    },
  })

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isTyping])

  const handleSend = () => {
    const msg = input.trim()
    if (!msg || sendMutation.isPending) return
    sendMutation.mutate(msg)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleQuickPrompt = (prompt: string) => {
    setInput(prompt)
    textareaRef.current?.focus()
  }

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] max-w-4xl mx-auto p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <div>
          <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2">
            <MessageSquare className="text-cyan-400" size={22} /> Чат с AI
          </h1>
          <p className="text-slate-400 text-sm mt-0.5">{projectData?.data.name}</p>
        </div>
        {messages.length > 0 && (
          <button
            onClick={() => clearMutation.mutate()}
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-400 transition-colors"
          >
            <Trash2 size={13} /> Очистить
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-1 mb-4">
        {isLoading ? (
          <div className="flex items-center justify-center h-32">
            <Loader size={24} className="animate-spin text-slate-600" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <div className="w-16 h-16 rounded-2xl bg-cyan-900/20 flex items-center justify-center mb-4">
              <Bot size={28} className="text-cyan-400" />
            </div>
            <h3 className="text-slate-300 font-semibold mb-2">Спросите AI о проекте</h3>
            <p className="text-slate-500 text-sm mb-6 max-w-sm">
              AI знает обо всех загруженных документах, задачах и анализе проекта
            </p>
            <div className="grid grid-cols-2 gap-2 w-full max-w-lg">
              {QUICK_PROMPTS.slice(0, 6).map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => handleQuickPrompt(prompt)}
                  className="text-left p-3 rounded-xl bg-slate-800/50 hover:bg-slate-700/50 border border-slate-700/50 hover:border-brand-600/50 text-xs text-slate-400 hover:text-slate-200 transition-all"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => (
              <MessageBubble key={msg.id} msg={msg} />
            ))}
            {isTyping && <TypingIndicator />}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* Quick prompts (when there are messages) */}
      {messages.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-2 flex-shrink-0 scrollbar-none">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              onClick={() => handleQuickPrompt(prompt)}
              className="flex-shrink-0 text-xs px-3 py-1.5 rounded-xl bg-slate-800/50 border border-slate-700/50 hover:border-brand-600/50 text-slate-400 hover:text-slate-200 transition-all whitespace-nowrap"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="glass-card p-3 flex-shrink-0">
        <div className="flex gap-3 items-end">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Спросите о проекте... (Enter — отправить, Shift+Enter — перенос)"
            rows={1}
            className="flex-1 bg-transparent text-slate-200 placeholder-slate-600 resize-none outline-none text-sm leading-relaxed max-h-32"
            style={{ minHeight: '24px' }}
            onInput={(e) => {
              const el = e.currentTarget
              el.style.height = 'auto'
              el.style.height = Math.min(el.scrollHeight, 128) + 'px'
            }}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || sendMutation.isPending}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all flex-shrink-0 ${
              input.trim() && !sendMutation.isPending
                ? 'bg-brand-600 hover:bg-brand-500 text-white'
                : 'bg-slate-800 text-slate-600 cursor-not-allowed'
            }`}
          >
            {sendMutation.isPending
              ? <Loader size={15} className="animate-spin" />
              : <Send size={15} />}
          </button>
        </div>
      </div>
    </div>
  )
}
