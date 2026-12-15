import { useEffect, useState } from 'react'
import { useAppState, cancelTask, cycleStatus, deleteTask, updateTask } from '../lib/store'
import { fetchHistory, fetchMessages, onRemoteChange, sendMessage, type EventAction, type HistoryItem } from '../lib/tasksSync'
import { TYPES, recurrenceLabel, ymd, type Message } from '../lib/types'
import { useAuth } from '../lib/auth'
import PhotoStrip from '../components/PhotoStrip'

interface Props {
  taskId: string
  onClose: () => void
  onProfile: (who: 'me' | 'partner') => void
}

const ACTION_LABEL: Record<EventAction, string> = {
  created: 'создано',
  started: 'взято в работу',
  completed: 'отмечено готовым',
  reopened: 'возвращено в работу',
  cancelled: 'отменено',
  rescheduled: 'срок перенесён',
  edited: 'изменено',
}

const STATUS_BUTTON: Record<string, { label: string; cls: string }> = {
  new: { label: 'Сделать', cls: 'bg-accent text-white shadow-sm' },
  in_progress: { label: 'В работе', cls: 'border-[1.5px] border-accent bg-accent/10 text-accent' },
  done: { label: 'Готово', cls: 'bg-ok text-white' },
  cancelled: { label: 'Вернуть в работу', cls: 'border-[1.5px] border-line bg-card text-ink2' },
}

function fmtAt(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export default function TaskDetail({ taskId, onClose, onProfile }: Props) {
  const { tasks, profiles } = useAppState()
  const { me } = useAuth()
  const t = tasks.find((x) => x.id === taskId)
  const [history, setHistory] = useState<HistoryItem[] | 'error' | null>(null)
  const [msgs, setMsgs] = useState<Message[] | 'error' | null>(null)
  const [msgText, setMsgText] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ title: '', comment: '', dueDate: '', dueTime: '' })
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    let alive = true
    setHistory(null)
    fetchHistory(taskId).then((h) => {
      if (alive) setHistory(h)
    })
    return () => {
      alive = false
    }
  }, [taskId])

  // Обсуждение дела: загрузка + опрос, пока карточка открыта
  useEffect(() => {
    let alive = true
    const apply = async () => {
      const fetched = await fetchMessages({ taskId })
      if (!alive) return
      if (fetched === 'error') {
        setMsgs((prev) => (prev === null ? 'error' : prev))
        return
      }
      setMsgs((prev) => {
        const pending = Array.isArray(prev)
          ? prev.filter((m) => m.pending && !fetched.some((f) => f.id === m.id))
          : []
        return [...fetched, ...pending]
      })
    }
    setMsgs(null)
    void apply()
    const iv = setInterval(() => {
      if (document.visibilityState === 'visible') void apply()
    }, 10000)
    // M4: реплика партнёра появляется сразу, опрос — страховка
    let rtTimer: ReturnType<typeof setTimeout> | undefined
    const offRemote = onRemoteChange((kind) => {
      if (kind !== 'messages' || !alive) return
      clearTimeout(rtTimer)
      rtTimer = setTimeout(() => void apply(), 400)
    })
    return () => {
      alive = false
      clearInterval(iv)
      clearTimeout(rtTimer)
      offRemote()
    }
  }, [taskId])

  // Дело удалили (мной или партнёром) — закрываем карточку
  useEffect(() => {
    if (!tasks.some((x) => x.id === taskId)) onClose()
  }, [tasks, taskId, onClose])

  if (!t) return null

  const info = TYPES.find((x) => x.id === t.type)!
  const isCreator = !t.creator || t.creator === 'me'
  const btn = STATUS_BUTTON[t.status] ?? STATUS_BUTTON.new

  const startEdit = () => {
    setDraft({ title: t.title, comment: t.comment, dueDate: t.dueDate, dueTime: t.dueTime })
    setEditing(true)
  }

  const saveEdit = () => {
    const title = draft.title.trim()
    if (!title) return
    updateTask(taskId, {
      title,
      comment: draft.comment.trim(),
      dueDate: draft.dueDate || t.dueDate,
      dueTime: draft.dueTime || t.dueTime,
    })
    setEditing(false)
  }

  const doDelete = () => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    deleteTask(taskId)
    onClose()
  }

  const sendMsg = () => {
    const text = msgText.trim()
    if (!text) return
    setMsgs((prev) => [...(Array.isArray(prev) ? prev : []), sendMessage(text, taskId)])
    setMsgText('')
  }

  const label = 'text-[13.5px] font-bold mb-1.5'
  const input =
    'w-full rounded-xl border-[1.5px] border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent'

  return (
    <div className="sheet-in fixed inset-0 z-50 flex flex-col bg-surface text-ink">
      <header className="flex items-center justify-between border-b border-line bg-card px-4 py-3">
        <button
          onClick={onClose}
          aria-label="Закрыть"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-surface text-ink2"
        >
          ✕
        </button>
        <div className="text-[15.5px] font-bold">Дело</div>
        <span className="w-9" />
      </header>

      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-6">
        {/* Шапка карточки */}
        <div className="flex items-start gap-3 rounded-2xl bg-card p-4 shadow-sm">
          <span className="text-3xl leading-8">{t.emoji}</span>
          <div className="min-w-0 flex-1">
            {editing ? (
              <input
                autoFocus
                className={input}
                maxLength={120}
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              />
            ) : (
              <div className="text-base font-bold">{t.title}</div>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-chip px-2 py-0.5 font-bold text-chipink">
                {info.emoji} {info.label}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-bold ${
                  t.status === 'done'
                    ? 'bg-ok text-white'
                    : t.status === 'cancelled'
                      ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                      : t.status === 'in_progress'
                        ? 'bg-accent/15 text-accent'
                        : 'bg-chip text-chipink'
                }`}
              >
                {t.status === 'done'
                  ? '✓ Готово'
                  : t.status === 'cancelled'
                    ? '✕ Отменено'
                    : t.status === 'in_progress'
                      ? 'В работе'
                      : 'Сделать'}
              </span>
              {t.recurrence && (
                <span className="rounded-full bg-chip px-2 py-0.5 font-bold text-chipink">
                  🔁 {recurrenceLabel(t.recurrence)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Исполнитель */}
        <div className="mt-3 rounded-2xl bg-card p-4 shadow-sm">
          <div className={label}>Исполнитель</div>
          <div className="flex gap-2">
            {(['me', 'partner'] as const).map((w) => (
              <button
                key={w}
                onClick={() => onProfile(w)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] px-3 py-2.5 text-sm font-bold transition-colors ${
                  t.assignee === w
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-ink2'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    t.assignee === w
                      ? 'bg-white'
                      : profiles[w].color === 'blue'
                        ? 'c-blue'
                        : 'c-orange'
                  }`}
                />
                {profiles[w].name}
                {w === 'me' ? ' (я)' : ''}
              </button>
            ))}
          </div>
          <div className="mt-1.5 text-xs text-ink2">Тап — открыть профиль</div>
        </div>

        {/* Срок и комментарий */}
        <div className="mt-3 rounded-2xl bg-card p-4 shadow-sm">
          <div className={label}>Срок</div>
          {editing ? (
            <div className="flex gap-2">
              <input
                type="date"
                className={input}
                value={draft.dueDate}
                onChange={(e) => setDraft((d) => ({ ...d, dueDate: e.target.value }))}
              />
              <input
                type="time"
                className={input}
                value={draft.dueTime}
                onChange={(e) => setDraft((d) => ({ ...d, dueTime: e.target.value }))}
              />
            </div>
          ) : (
            <div className="text-sm font-semibold">
              {t.dueDate === ymd(new Date()) ? 'сегодня' : t.dueDate.split('-').reverse().join('.')} в{' '}
              {t.dueTime}
            </div>
          )}

          <div className={`${label} mt-4`}>Комментарий</div>
          {editing ? (
            <textarea
              className={`${input} resize-none`}
              rows={2}
              maxLength={1000}
              value={draft.comment}
              onChange={(e) => setDraft((d) => ({ ...d, comment: e.target.value }))}
              placeholder="Например: молоко, сыр, кофе"
            />
          ) : (
            <div className="text-sm text-ink2">{t.comment || '—'}</div>
          )}
        </div>

        {/* Фото */}
        {me?.pair_id && (
          <div className="mt-3 rounded-2xl bg-card p-4 shadow-sm">
            <div className={label}>
              Фото <span className="font-medium text-ink2">— до 3, необязательно</span>
            </div>
            <PhotoStrip
              pairId={me.pair_id}
              taskId={taskId}
              photos={t.photos ?? []}
              onChange={(paths) => updateTask(taskId, { photos: paths })}
            />
          </div>
        )}

        {/* Обсуждение */}
        <div className="mt-3 rounded-2xl bg-card p-4 shadow-sm">
          <div className={label}>Обсуждение</div>
          {msgs === null && <div className="text-xs text-ink2">Загрузка…</div>}
          {msgs === 'error' && (
            <div className="text-xs text-ink2">Появится при следующем подключении</div>
          )}
          {Array.isArray(msgs) && msgs.length === 0 && (
            <div className="text-xs text-ink2">Пока никто не писал — скажите что-нибудь 🐾</div>
          )}
          {Array.isArray(msgs) && msgs.length > 0 && (
            <ul className="space-y-2">
              {msgs.map((m) => (
                <li
                  key={m.id}
                  className={`flex ${m.sender === 'me' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-2.5 py-1.5 text-sm ${
                      m.sender === 'me' ? 'bg-accent text-white' : 'bg-surface text-ink'
                    }`}
                  >
                    <div className="text-[10px] font-bold opacity-70">
                      {profiles[m.sender].name}
                      {m.sender === 'me' ? ' (я)' : ''}
                    </div>
                    <div className="whitespace-pre-wrap break-words">{m.text}</div>
                    <div className="mt-0.5 text-right text-[10px] opacity-70">
                      {new Date(m.at).toLocaleTimeString('ru-RU', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {m.pending ? ' · …' : ''}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2.5 flex gap-2">
            <input
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMsg()}
              maxLength={2000}
              placeholder="Написать в обсуждение…"
              className="h-9 min-w-0 flex-1 rounded-full border-[1.5px] border-line bg-surface px-3.5 text-sm outline-none focus:border-accent"
            />
            <button
              onClick={sendMsg}
              disabled={!msgText.trim()}
              aria-label="Отправить"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-white disabled:opacity-40"
            >
              ↑
            </button>
          </div>
        </div>

        {/* История */}
        <div className="mt-3 rounded-2xl bg-card p-4 shadow-sm">
          <div className={label}>История</div>
          {history === null && <div className="text-xs text-ink2">Загрузка…</div>}
          {history === 'error' && (
            <div className="text-xs text-ink2">История появится при следующем подключении</div>
          )}
          {history && history !== 'error' && history.length === 0 && (
            <div className="text-xs text-ink2">Пока пусто</div>
          )}
          {history && history !== 'error' && history.length > 0 && (
            <ul className="space-y-1.5">
              {history.map((h, i) => (
                <li key={i} className="flex items-baseline gap-2 text-xs">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      h.actor === 'me' ? 'c-blue' : 'c-orange'
                    }`}
                  />
                  <span className="font-semibold">{ACTION_LABEL[h.action]}</span>
                  <span className="text-ink2">— {profiles[h.actor].name}</span>
                  <span className="ml-auto shrink-0 text-ink2">{fmtAt(h.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Действия создателя */}
        {isCreator && !editing && (
          <div className="mt-3 space-y-2">
            <button
              onClick={startEdit}
              className="w-full rounded-2xl border border-line bg-card px-4 py-3 text-sm font-bold text-ink shadow-sm"
            >
              ✏️ Редактировать и перенести срок
            </button>
            {t.status !== 'cancelled' && (
              <button
                onClick={() => cancelTask(taskId)}
                className="w-full rounded-2xl border border-red-200 bg-card px-4 py-3 text-sm font-bold text-red-600 shadow-sm dark:border-red-900 dark:text-red-400"
              >
                ✕ Отменить дело
              </button>
            )}
            <button
              onClick={doDelete}
              className={`w-full rounded-2xl px-4 py-3 text-sm font-bold shadow-sm transition-colors ${
                confirmDelete
                  ? 'bg-red-600 text-white'
                  : 'border border-red-200 bg-card text-red-600 dark:border-red-900 dark:text-red-400'
              }`}
            >
              {confirmDelete ? 'Точно удалить? Ещё раз — и пропадёт навсегда' : '🗑 Удалить дело'}
            </button>
          </div>
        )}
        {!isCreator && (
          <p className="mt-3 text-center text-xs text-ink2">
            Дело создал(а) {t.creator === 'partner' ? profiles.partner.name : profiles.me.name} —
            правки доступны ему/ей
          </p>
        )}
      </div>

      {/* Нижняя панель: статус + редактирование */}
      <div className="border-t border-line bg-card px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {editing ? (
          <div className="flex gap-2">
            <button
              onClick={() => setEditing(false)}
              className="flex-1 rounded-2xl border border-line px-4 py-3 text-sm font-bold text-ink2"
            >
              Отмена
            </button>
            <button
              onClick={saveEdit}
              disabled={!draft.title.trim()}
              className="flex-[2] rounded-2xl bg-accent px-4 py-3 text-sm font-bold text-white shadow-lg disabled:opacity-40"
            >
              ✓ Сохранить
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              onClick={() => cycleStatus(taskId)}
              className={`flex-1 rounded-2xl px-4 py-3 text-sm font-bold transition-colors ${btn.cls}`}
            >
              {btn.label}
            </button>
            {isCreator && (
              <button
                onClick={onClose}
                className="rounded-2xl border border-line px-4 py-3 text-sm font-bold text-ink2"
              >
                Закрыть
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
