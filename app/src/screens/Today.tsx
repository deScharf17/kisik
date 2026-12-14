import { useState } from 'react'
import { useAppState, cycleStatus } from '../lib/store'
import { TYPES, ymd, pad2, recurrenceLabel, type Assignee, type Task, type TaskStatus } from '../lib/types'

interface Props {
  onCreate: () => void
  onProfile: (who: Assignee) => void
  onOpen: (taskId: string) => void
}

const STATUS_LABEL: Partial<Record<TaskStatus, string>> = {
  new: 'Взять в работу',
  in_progress: 'Отметить готовым',
  done: 'Вернуть в работу',
}

function dueInfo(t: Task, now: Date): { text: string; over: boolean } {
  const nowAt = `${ymd(now)}T${pad2(now.getHours())}:${pad2(now.getMinutes())}`
  const dueAt = `${t.dueDate}T${t.dueTime}`
  if (dueAt < nowAt) return { text: '⏳ просрочено', over: true }
  if (t.dueDate === ymd(now)) return { text: `до ${t.dueTime}`, over: false }
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const d = new Date(`${t.dueDate}T00:00:00`)
  const day = t.dueDate === ymd(tomorrow) ? 'завтра' : `${d.getDate()}.${d.getMonth() + 1}`
  return { text: `${day} до ${t.dueTime}`, over: false }
}

function TaskCard({
  t,
  profile,
  now,
  onCycle,
  onOpen,
}: {
  t: Task
  profile: { name: string; color: 'blue' | 'orange' }
  now: Date
  onCycle: () => void
  onOpen: () => void
}) {
  const due = dueInfo(t, now)
  const done = t.status === 'done'
  const wip = t.status === 'in_progress'
  return (
    <div
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      className={`flex cursor-pointer items-start gap-3 rounded-2xl bg-card p-3 shadow-sm transition-colors hover:bg-card/70 ${
        done ? 'opacity-70' : ''
      }`}
    >
      <span className="text-xl leading-6">{t.emoji}</span>
      <div className="min-w-0 flex-1">
        <div className={`text-sm font-semibold ${done ? 'text-ink2 line-through' : ''}`}>
          {t.title}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          {done ? (
            <span className="font-bold text-ok">✓ выполнено</span>
          ) : (
            <span
              className={`rounded-full px-2 py-0.5 font-bold ${
                due.over ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-chip text-chipink'
              }`}
            >
              {due.text}
            </span>
          )}
          {wip && (
            <span className="rounded-full bg-accent/15 px-2 py-0.5 font-bold text-accent">
              в работе
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink2">
            <span
              className={`h-2 w-2 rounded-full ${
                profile.color === 'blue' ? 'c-blue' : 'c-orange'
              }`}
            />
            {profile.name}
          </span>
          {t.recurrence && (
            <span
              title="Повторяющееся дело"
              className="rounded-full bg-chip px-2 py-0.5 font-bold text-chipink"
            >
              🔁 {recurrenceLabel(t.recurrence)}
            </span>
          )}
        </div>
        {t.comment && <div className="mt-1 truncate text-xs text-ink2">💬 {t.comment}</div>}
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation()
          onCycle()
        }}
        aria-label={STATUS_LABEL[t.status] ?? 'Вернуть в работу'}
        className={`mt-0.5 shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
          done
            ? 'bg-ok text-white'
            : wip
              ? 'border-[1.5px] border-accent bg-accent/10 text-accent'
              : t.status === 'cancelled'
                ? 'border-[1.5px] border-line bg-card text-ink2'
                : 'bg-accent text-white shadow-sm'
        }`}
      >
        {done ? 'Готово' : wip ? 'В работе' : t.status === 'cancelled' ? 'Вернуть' : 'Сделать'}
      </button>
    </div>
  )
}

export default function Today({ onCreate, onProfile, onOpen }: Props) {
  const { tasks, profiles } = useAppState()
  const [showDone, setShowDone] = useState(false)

  const now = new Date()
  const today = ymd(now)
  const nowAt = `${today}T${pad2(now.getHours())}:${pad2(now.getMinutes())}`

  // «Сегодня»: все, что не позже сегодня (включая просроченные с прошлых дней)
  const visible = tasks.filter((t) => t.dueDate <= today && t.status !== 'cancelled')
  const active = visible.filter((t) => t.status !== 'done')
  const done = visible.filter((t) => t.status === 'done')
  const cancelled = tasks.filter((t) => t.dueDate <= today && t.status === 'cancelled')

  const sortFn = (a: Task, b: Task) => {
    const ka = `${a.dueDate}T${a.dueTime}`
    const kb = `${b.dueDate}T${b.dueTime}`
    const oa = ka < nowAt ? 0 : 1
    const ob = kb < nowAt ? 0 : 1
    return oa - ob || ka.localeCompare(kb)
  }

  const pct = visible.length ? Math.round((done.length / visible.length) * 100) : 0

  return (
    <div>
      {/* Шапка */}
      <header className="relative">
        <div className="absolute top-0 right-0 flex gap-1.5">
          {(['me', 'partner'] as Assignee[]).map((w) => (
            <button
              key={w}
              onClick={() => onProfile(w)}
              aria-label={`Профиль: ${profiles[w].name}`}
              className={`flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-surface text-xs font-bold text-white shadow-sm ${
                profiles[w].color === 'blue' ? 'c-blue' : 'c-orange'
              }`}
            >
              {profiles[w].photo ? (
                <img src={profiles[w].photo} alt="" className="h-full w-full object-cover" />
              ) : (
                profiles[w].name.slice(0, 1)
              )}
            </button>
          ))}
        </div>
        <div className="text-2xl">🐱</div>
        <h1 className="mt-1 text-xl font-bold">
          Сегодня,{' '}
          {now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
        </h1>
        <p className="mt-0.5 text-sm text-ink2">
          {done.length} из {visible.length} выполнено
        </p>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-accent2 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </header>

      {active.length === 0 && (
        <div className="mt-10 rounded-2xl bg-card p-6 text-center shadow-sm">
          <div className="text-4xl">🏆</div>
          <p className="mt-3 font-semibold">Все дела сделаны. Идеальный партнёр!</p>
          <p className="mt-1 text-sm text-ink2">Кисик гордится вами 🐱</p>
        </div>
      )}

      {/* Секции по видам задач */}
      {TYPES.map((info) => {
        const list = active.filter((t) => t.type === info.id).sort(sortFn)
        if (list.length === 0) return null
        return (
          <section key={info.id} className="mt-5">
            <h2 className="mb-2 flex items-center gap-2 text-xs font-bold tracking-wider text-ink2 uppercase">
              {info.emoji} {info.label}
              <span className="rounded-full bg-card px-2 py-0.5 text-[11px] tracking-normal normal-case shadow-sm">
                {list.length}
              </span>
            </h2>
            <div className="space-y-2">
              {list.map((t) => (
                <TaskCard
                  key={t.id}
                  t={t}
                  profile={profiles[t.assignee]}
                  now={now}
                  onCycle={() => cycleStatus(t.id)}
                  onOpen={() => onOpen(t.id)}
                />
              ))}
            </div>
          </section>
        )
      })}

      {/* Готово (сворачивается) */}
      {done.length > 0 && (
        <section className="mt-5">
          <button
            onClick={() => setShowDone((v) => !v)}
            className="flex w-full items-center gap-2 rounded-2xl bg-card px-4 py-3 text-sm font-bold text-ink2 shadow-sm"
          >
            ✅ Готово ({done.length})
            <span className={`ml-auto transition-transform ${showDone ? 'rotate-180' : ''}`}>
              ▾
            </span>
          </button>
          {showDone && (
            <div className="mt-2 space-y-2">
              {[...done, ...cancelled].sort(sortFn).map((t) => (
                <TaskCard
                  key={t.id}
                  t={t}
                  profile={profiles[t.assignee]}
                  now={now}
                  onCycle={() => cycleStatus(t.id)}
                  onOpen={() => onOpen(t.id)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <p className="mt-6 text-center text-xs text-ink2">
        Общие дела пары · синхронизируются с сервером 🐾
      </p>

      {/* FAB */}
      <button
        onClick={onCreate}
        aria-label="Новое дело"
        className="fixed right-4 bottom-20 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-3xl font-light text-white shadow-lg transition-transform active:scale-95"
      >
        +
      </button>
    </div>
  )
}
