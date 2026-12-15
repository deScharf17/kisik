import { Fragment, useEffect, useRef, useState } from 'react'
import { getTasks, replaceTasks, useAppState } from '../lib/store'
import { fetchMessages, onRemoteChange, sendMessage, syncNow } from '../lib/tasksSync'
import { ymd, type Message, type Task } from '../lib/types'

const POLL_MS = 8000

interface Props {
  onOpen: (taskId: string) => void
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

function fmtDay(iso: string): string {
  const d = new Date(iso)
  const today = ymd(new Date())
  const yesterday = ymd(new Date(Date.now() - 86400000))
  const day = ymd(d)
  if (day === today) return 'Сегодня'
  if (day === yesterday) return 'Вчера'
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

const STATUS_TEXT: Record<string, string> = {
  new: 'Сделать',
  in_progress: 'В работе',
  done: '✓ Готово',
  cancelled: 'Отменено',
}

function Bubble({
  m,
  tasks,
  onOpen,
}: {
  m: Message
  tasks: Task[]
  onOpen: (taskId: string) => void
}) {
  const mine = m.sender === 'me'
  const task = m.taskId ? tasks.find((t) => t.id === m.taskId) : undefined

  // Дело удалили — сообщение-ссылка исчезает вместе с ним (cascade),
  // локальный список может отставать на одну перезагрузку
  if (m.taskId && !task) return null

  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[82%] rounded-2xl px-3 py-2 shadow-sm ${
          mine ? 'bg-accent text-white' : 'bg-card text-ink'
        } ${task ? 'min-w-[220px]' : ''}`}
      >
        {task ? (
          <button
            onClick={() => onOpen(task.id)}
            className="flex w-full items-center gap-2 text-left"
          >
            <span className="text-xl">{task.emoji}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-bold">{task.title}</span>
              <span
                className={`block text-[11px] ${mine ? 'text-white/80' : 'text-ink2'}`}
              >
                {STATUS_TEXT[task.status] ?? ''} · нажмите, чтобы открыть
              </span>
            </span>
            <span className={`text-sm ${mine ? 'text-white/80' : 'text-ink2'}`}>↗</span>
          </button>
        ) : (
          <span className="whitespace-pre-wrap break-words text-sm">{m.text}</span>
        )}
        <div
          className={`mt-1 text-right text-[10px] ${mine ? 'text-white/70' : 'text-ink2'}`}
        >
          {fmtTime(m.at)}
          {m.pending ? ' · отправляется…' : ''}
        </div>
      </div>
    </div>
  )
}

export default function Chat({ onOpen }: Props) {
  const { tasks } = useAppState()
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [text, setText] = useState('')
  const [picker, setPicker] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  const refresh = async () => {
    const fetched = await fetchMessages()
    if (fetched === 'error') {
      setFailed(true) // старый список не трогаем, поллинг повторит
      return
    }
    setFailed(false)
    setMessages((prev) => {
      // Локальные «отправляющиеся» сообщения живут до подтверждения сервером
      const pending = (prev ?? []).filter(
        (m) => m.pending && !fetched.some((f) => f.id === m.id),
      )
      return [...fetched, ...pending]
    })
    // Заодно подтягиваем дела — карточки-ссылки и статусы актуальны
    const merged = await syncNow(getTasks())
    if (merged) replaceTasks(merged)
  }

  useEffect(() => {
    let alive = true
    void refresh()
    const iv = setInterval(() => {
      if (alive && document.visibilityState === 'visible') void refresh()
    }, POLL_MS)
    const onVis = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVis)
    // M4: сообщение партнёра приходит сразу, поллинг — страховка
    let rtTimer: ReturnType<typeof setTimeout> | undefined
    const offRemote = onRemoteChange((kind) => {
      if (kind !== 'messages' || !alive) return
      clearTimeout(rtTimer)
      rtTimer = setTimeout(() => void refresh(), 400)
    })
    return () => {
      alive = false
      clearInterval(iv)
      clearTimeout(rtTimer)
      document.removeEventListener('visibilitychange', onVis)
      offRemote()
    }
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const send = () => {
    const t = text.trim()
    if (!t) return
    setMessages((prev) => [...(prev ?? []), sendMessage(t)])
    setText('')
  }

  const attach = (task: Task) => {
    setMessages((prev) => [...(prev ?? []), sendMessage('', task.id)])
    setPicker(false)
  }

  const attachable = tasks
    .filter((t) => t.status !== 'cancelled')
    .sort((a, b) => `${a.dueDate}${a.dueTime}`.localeCompare(`${b.dueDate}${b.dueTime}`))

  const today = ymd(new Date())
  let lastDay = ''

  return (
    <div className="mx-auto flex h-dvh w-full max-w-lg flex-col bg-surface px-4 pt-3 pb-[66px] text-ink">
      {/* Шапка */}
      <header className="border-b border-line pb-2.5">
        <div className="text-[15.5px] font-bold">💬 Чат</div>
        <div className="text-xs text-ink2">Общий чат пары · сообщения и ссылки на дела</div>
      </header>

      {/* Лента */}
      <div className="flex-1 overflow-y-auto py-3">
        {messages === null && !failed && (
          <p className="mt-8 text-center text-sm text-ink2">Загрузка…</p>
        )}
        {messages === null && failed && (
          <div className="mt-8 flex flex-col items-center gap-3 text-center">
            <span className="text-3xl">🙀</span>
            <p className="text-sm font-semibold text-ink2">
              Не удалось загрузить сообщения.<br />Проверьте интернет.
            </p>
            <button
              onClick={() => void refresh()}
              className="rounded-2xl bg-accent px-5 py-2.5 text-sm font-bold text-white shadow-lg"
            >
              Попробовать снова
            </button>
          </div>
        )}
        {messages !== null && messages.length === 0 && (
          <div className="mt-10 flex flex-col items-center gap-2 text-center">
            <span className="text-4xl">🐾</span>
            <p className="text-sm font-semibold text-ink2">
              Пока пусто — напишите первым.
            </p>
            <p className="text-xs text-ink2">
              📎 прикрепит карточку дела: партнёр откроет её тапом.
            </p>
          </div>
        )}
        {messages?.map((m) => {
          const day = ymd(new Date(m.at))
          const showDay = day !== lastDay
          lastDay = day
          return (
            <Fragment key={m.id}>
              {showDay && (
                <div className="my-2 flex justify-center">
                  <span className="rounded-full bg-chip px-3 py-1 text-[11px] font-bold text-chipink">
                    {fmtDay(m.at)}
                  </span>
                </div>
              )}
              <div className="mb-2">
                <Bubble m={m} tasks={tasks} onOpen={onOpen} />
              </div>
            </Fragment>
          )
        })}
        <div ref={endRef} />
      </div>

      {/* Поле ввода */}
      <div className="flex items-center gap-2 border-t border-line pt-2.5">
        <button
          onClick={() => setPicker(true)}
          aria-label="Прикрепить задачу"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-card text-lg"
        >
          📎
        </button>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
          maxLength={2000}
          placeholder="Сообщение…"
          className="h-10 min-w-0 flex-1 rounded-full border-[1.5px] border-line bg-card px-4 text-sm outline-none focus:border-accent"
        />
        <button
          onClick={send}
          disabled={!text.trim()}
          aria-label="Отправить"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-base font-bold text-white shadow-md disabled:opacity-40"
        >
          ↑
        </button>
      </div>

      {/* Выбор задачи для ссылки */}
      {picker && (
        <div
          onClick={() => setPicker(false)}
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sheet-in max-h-[70vh] overflow-y-auto rounded-t-3xl bg-surface px-4 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] text-ink"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="text-[15.5px] font-bold">Прикрепить задачу</div>
              <button
                onClick={() => setPicker(false)}
                aria-label="Закрыть"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-card text-ink2"
              >
                ✕
              </button>
            </div>
            {attachable.length === 0 && (
              <p className="py-6 text-center text-sm text-ink2">Дел пока нет — создайте их.</p>
            )}
            {attachable.map((t) => (
              <button
                key={t.id}
                onClick={() => attach(t)}
                className="mb-2 flex w-full items-center gap-3 rounded-2xl bg-card p-3 text-left shadow-sm"
              >
                <span className="text-xl">{t.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{t.title}</span>
                  <span className="block text-xs text-ink2">
                    {t.dueDate === today ? 'сегодня' : t.dueDate.split('-').reverse().join('.')} в{' '}
                    {t.dueTime} · {STATUS_TEXT[t.status] ?? ''}
                  </span>
                </span>
                <span className="text-lg text-accent">＋</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
