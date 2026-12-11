import { useState } from 'react'

type Status = 'new' | 'in_progress' | 'done'

interface Task {
  id: string
  emoji: string
  title: string
  due: string
  note?: string
  status: Status
}

/** Демо-данные до подключения базы (этап M3) */
const DEMO: Task[] = [
  {
    id: '1',
    emoji: '🍳',
    title: 'Приготовить ужин',
    due: '19:00',
    note: 'для Ани',
    status: 'in_progress',
  },
  {
    id: '2',
    emoji: '🛒',
    title: 'Купить продукты',
    due: '18:30',
    note: 'молоко, сыр, кофе',
    status: 'new',
  },
  { id: '3', emoji: '🧹', title: 'Помыть полы', due: '20:00', status: 'new' },
  { id: '4', emoji: '👕', title: 'Постирать вещи', due: '21:00', status: 'new' },
  {
    id: '5',
    emoji: '🐈',
    title: 'Покормить кота',
    due: '19:00',
    status: 'done',
  },
  { id: '6', emoji: '🧺', title: 'Помыть посуду', due: '18:00', status: 'done' },
]

function todayLabel(): string {
  const d = new Date()
  const day = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  return `Сегодня, ${day}`
}

function TaskCard({ task, onToggle }: { task: Task; onToggle: (id: string) => void }) {
  const active = task.status === 'in_progress'
  const done = task.status === 'done'
  return (
    <div
      className={`flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm transition-colors ${
        active ? 'border-accent' : 'border-transparent'
      }`}
    >
      <span className="text-xl">{task.emoji}</span>
      <div className="min-w-0 flex-1">
        <div
          className={`truncate text-sm font-semibold ${
            done ? 'text-ink2 line-through' : ''
          }`}
        >
          {task.title}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink2">
          {done ? (
            <span className="text-ok">✓ выполнено</span>
          ) : (
            <span className="rounded-full bg-chip px-2 py-0.5 font-bold text-chipink">
              до {task.due}
            </span>
          )}
          {task.note && <span className="truncate">{task.note}</span>}
        </div>
      </div>
      <button
        onClick={() => onToggle(task.id)}
        aria-label={done ? 'Вернуть в работу' : 'Отметить готовым'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold transition-colors ${
          done
            ? 'border-ok bg-ok text-white'
            : active
              ? 'border-accent text-accent'
              : 'border-line text-transparent hover:border-ink2'
        }`}
      >
        ✓
      </button>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  if (!children || (Array.isArray(children) && children.length === 0)) return null
  return (
    <section className="mt-5">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink2">
        {title}
      </h2>
      <div className="space-y-2">{children}</div>
    </section>
  )
}

export default function Today() {
  const [tasks, setTasks] = useState<Task[]>(DEMO)

  const toggle = (id: string) =>
    setTasks((ts) =>
      ts.map((t) =>
        t.id === id
          ? { ...t, status: t.status === 'done' ? 'new' : 'done' }
          : t,
      ),
    )

  const doneCount = tasks.filter((t) => t.status === 'done').length
  const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0

  const inProgress = tasks.filter((t) => t.status === 'in_progress')
  const todo = tasks.filter((t) => t.status === 'new')
  const done = tasks.filter((t) => t.status === 'done')

  return (
    <div>
      {/* Шапка */}
      <header>
        <div className="text-2xl">🐱</div>
        <h1 className="mt-1 text-xl font-bold">{todayLabel()}</h1>
        <p className="mt-0.5 text-sm text-ink2">
          {doneCount} из {tasks.length} выполнено
        </p>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-accent2 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </header>

      <Section title="В работе">
        {inProgress.map((t) => (
          <TaskCard key={t.id} task={t} onToggle={toggle} />
        ))}
      </Section>

      <Section title="Осталось">
        {todo.map((t) => (
          <TaskCard key={t.id} task={t} onToggle={toggle} />
        ))}
      </Section>

      <Section title="Выполнено">
        {done.map((t) => (
          <TaskCard key={t.id} task={t} onToggle={toggle} />
        ))}
      </Section>

      <p className="mt-6 text-center text-xs text-ink2">
        Пока демо-данные · подключим базу на этапе M3 🐾
      </p>

      {/* Кнопка добавления — заработает в M3 */}
      <button
        title="Новое дело (появится в M3)"
        className="fixed right-4 bottom-20 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-3xl font-light text-white shadow-lg transition-transform active:scale-95"
        onClick={() => alert('Создание дела заработает на этапе M3 🐾')}
      >
        +
      </button>
    </div>
  )
}
