import { useSyncExternalStore } from 'react'
import type { AppState, Assignee, PersonStats, Profile, Task, TaskStatus, Template, TaskType } from './types'
import { ymd, pad2 } from './types'
import { BUILTIN_TEMPLATES } from './templates'
import { enqueueDel, enqueueEvent, enqueuePut, notifyPartner } from './tasksSync'
import { deleteTaskPhotos } from './photos'

const KEY = 'kisik-state-v1'

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

/* ─────────────── seed (первый запуск: демо-данные) ─────────────── */

function emptyStats(): PersonStats {
  return {
    done: 0,
    onTime: 0,
    streak: 0,
    byTitle: {},
    byType: { personal: 0, partner: 0, shared: 0, cat: 0 },
    lateNight: 0,
    perDay: {},
    perDayMax: 0,
    cleanRooms: {},
    repeatsDone: 0,
  }
}

function seed(): AppState {
  const today = ymd(new Date())
  const mk = (
    t: Partial<Task> & {
      emoji: string
      title: string
      type: TaskType
      assignee: Assignee
      dueTime: string
    },
  ): Task => ({
    id: uid(),
    dueDate: today,
    comment: '',
    status: 'new',
    createdAt: new Date().toISOString(),
    demo: true, // демо-сид не уходит в общую БД
    ...t,
  })

  const tasks: Task[] = [
    mk({ emoji: '📦', title: 'Сходить на пункт выдачи', type: 'personal', assignee: 'me', dueTime: '18:30' }),
    mk({ emoji: '🤝', title: 'Встретить после работы', type: 'personal', assignee: 'partner', dueTime: '18:00' }),
    mk({ emoji: '💊', title: 'Сходить в аптеку', type: 'partner', assignee: 'partner', dueTime: '20:00' }),
    mk({
      emoji: '🛒',
      title: 'Купить продукты',
      type: 'shared',
      assignee: 'partner',
      dueTime: '19:00',
      status: 'in_progress',
      comment: 'молоко, сыр, кофе',
    }),
    mk({ emoji: '🧹', title: 'Уборка: кухня', type: 'shared', assignee: 'me', dueTime: '20:30', rooms: ['Кухня'] }),
    mk({ emoji: '🍽', title: 'Помыть посуду', type: 'shared', assignee: 'partner', dueTime: '09:00' }),
    mk({
      emoji: '🚽',
      title: 'Поменять лоток',
      type: 'cat',
      assignee: 'me',
      dueTime: '21:00',
      recurrence: { freq: 'daily' },
    }),
    mk({
      emoji: '🍖',
      title: 'Покормить',
      type: 'cat',
      assignee: 'partner',
      dueTime: '19:00',
      status: 'done',
      completedAt: new Date().toISOString(),
      countedOnTime: true,
    }),
  ]

  const stats: Record<Assignee, PersonStats> = {
    me: {
      ...emptyStats(),
      done: 38,
      onTime: 35,
      streak: 4,
      byTitle: { 'Купить продукты': 3, 'Помыть посуду': 6 },
      byType: { personal: 12, partner: 0, shared: 14, cat: 12 },
      perDayMax: 3,
      cleanRooms: { '2026-12-08': ['Кухня'] },
    },
    partner: {
      ...emptyStats(),
      done: 42,
      onTime: 37,
      streak: 9,
      byTitle: { 'Купить продукты': 7, 'Помыть посуду': 10 },
      byType: { personal: 10, partner: 4, shared: 10, cat: 18 },
      lateNight: 1,
      perDay: { '2026-12-09': 4 },
      perDayMax: 4,
      cleanRooms: { '2026-12-10': ['Кухня', 'Коридор'] },
    },
  }

  return {
    tasks,
    templates: [...BUILTIN_TEMPLATES],
    profiles: {
      me: { name: 'Аня', photo: '', color: 'blue' },
      partner: { name: 'Борис', photo: '', color: 'orange' },
    },
    stats,
    pairSince: today,
  }
}

/* ─────────────── хранилище ─────────────── */

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      if (parsed && Array.isArray(parsed.tasks) && parsed.profiles) return parsed
    }
  } catch {
    // повреждённые данные — начинаем заново
  }
  return seed()
}

let state: AppState = load()
const listeners = new Set<() => void>()

function commit(next: AppState) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // переполнение localStorage — не критично для списка
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

function getState(): AppState {
  return state
}

/** Сырой доступ к состоянию (для синхронизации) */
export function getTasks(): Task[] {
  return state.tasks
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState, getState)
}

/* ─────────────── действия ─────────────── */

export function addTask(t: Task) {
  commit({ ...state, tasks: [...state.tasks, t] })
  if (!t.demo) {
    enqueuePut(t)
    enqueueEvent(t.id, 'created')
    notifyPartner(
      'Новое дело 🐱',
      `${t.emoji} ${t.title} · до ${t.dueTime}`,
      './#/today',
    )
  }
}

/** Заменить список дел (после синхронизации с сервером) */
export function replaceTasks(tasks: Task[]) {
  commit({ ...state, tasks })
}

function countDone(t: Task, s: PersonStats, now: Date): PersonStats {
  const nowAt = `${ymd(now)}T${pad2(now.getHours())}:${pad2(now.getMinutes())}`
  const dueAt = `${t.dueDate}T${t.dueTime}`
  const onTime = nowAt <= dueAt
  const day = ymd(now)
  const perDay = { ...s.perDay, [day]: (s.perDay[day] ?? 0) + 1 }
  const cleanRooms = t.rooms
    ? { ...s.cleanRooms, [day]: Array.from(new Set([...(s.cleanRooms[day] ?? []), ...t.rooms])) }
    : s.cleanRooms
  return {
    ...s,
    done: s.done + 1,
    onTime: s.onTime + (onTime ? 1 : 0),
    byTitle: { ...s.byTitle, [t.title]: (s.byTitle[t.title] ?? 0) + 1 },
    byType: { ...s.byType, [t.type]: (s.byType[t.type] ?? 0) + 1 },
    lateNight: s.lateNight + (now.getHours() >= 23 || now.getHours() < 5 ? 1 : 0),
    perDay,
    perDayMax: Math.max(s.perDayMax, perDay[day]),
    cleanRooms,
  }
}

function uncountDone(t: Task, s: PersonStats): PersonStats {
  return {
    ...s,
    done: Math.max(0, s.done - 1),
    onTime: Math.max(0, s.onTime - (t.countedOnTime ? 1 : 0)),
    byTitle: { ...s.byTitle, [t.title]: Math.max(0, (s.byTitle[t.title] ?? 0) - 1) },
    byType: { ...s.byType, [t.type]: Math.max(0, (s.byType[t.type] ?? 0) - 1) },
    // perDay/lateNight/cleanRooms не откатываем: отмена «готово» — редкое действие
  }
}

/** Новое → В работе → Готово → Новое (из «Отменено» — возврат в работу) */
export function cycleStatus(id: string) {
  const t0 = state.tasks.find((t) => t.id === id)
  if (!t0) return

  const next: TaskStatus =
    t0.status === 'new' ? 'in_progress' : t0.status === 'in_progress' ? 'done' : 'new'

  let stats = state.stats
  let task: Task = { ...t0, status: next }

  if (next === 'done') {
    const now = new Date()
    stats = { ...stats, [t0.assignee]: countDone(t0, stats[t0.assignee], now) }
    const nowAt = `${ymd(now)}T${pad2(now.getHours())}:${pad2(now.getMinutes())}`
    task = {
      ...task,
      completedAt: now.toISOString(),
      countedOnTime: nowAt <= `${t0.dueDate}T${t0.dueTime}`,
    }
  } else if (t0.status === 'done') {
    stats = { ...stats, [t0.assignee]: uncountDone(t0, stats[t0.assignee]) }
    task = { ...task, completedAt: undefined, countedOnTime: undefined }
  }

  commit({
    ...state,
    stats,
    tasks: state.tasks.map((t) => (t.id === id ? task : t)),
  })
  if (!task.demo) {
    enqueuePut(task)
    enqueueEvent(
      id,
      next === 'in_progress' ? 'started' : next === 'done' ? 'completed' : 'reopened',
    )
    notifyPartner(
      next === 'done'
        ? 'Готово ✅'
        : next === 'in_progress'
          ? 'В работе 🔨'
          : 'Снова в работе 🔁',
      `${task.emoji} ${task.title}`,
      './#/today',
    )
  }
}

/** Отменить дело (создатель; подтверждение — на клиенте) */
export function cancelTask(id: string) {
  const t0 = state.tasks.find((t) => t.id === id)
  if (!t0 || t0.status === 'cancelled') return

  let stats = state.stats
  if (t0.status === 'done') stats = { ...stats, [t0.assignee]: uncountDone(t0, stats[t0.assignee]) }

  const task: Task = { ...t0, status: 'cancelled', completedAt: undefined, countedOnTime: undefined }
  commit({
    ...state,
    stats,
    tasks: state.tasks.map((t) => (t.id === id ? task : t)),
  })
  if (!task.demo) {
    enqueuePut(task)
    enqueueEvent(id, 'cancelled')
  }
}

/** Правка дела (создатель): поля, перенос срока */
export function updateTask(id: string, patch: Partial<Task>) {
  const t0 = state.tasks.find((t) => t.id === id)
  if (!t0) return

  const task: Task = { ...t0, ...patch, id: t0.id }
  const rescheduled = patch.dueDate !== undefined || patch.dueTime !== undefined
  const photosOnly = Object.keys(patch).length === 1 && 'photos' in patch
  commit({ ...state, tasks: state.tasks.map((t) => (t.id === id ? task : t)) })
  if (!task.demo) {
    enqueuePut(task)
    // Прикрепление фото — не «правка дела», в историю не пишем
    if (!photosOnly) {
      enqueueEvent(id, rescheduled && Object.keys(patch).length <= 2 ? 'rescheduled' : 'edited')
    }
  }
}

/** Удалить дело (создатель) */
export function deleteTask(id: string) {
  const t0 = state.tasks.find((t) => t.id === id)
  if (!t0) return

  let stats = state.stats
  if (t0.status === 'done') stats = { ...stats, [t0.assignee]: uncountDone(t0, stats[t0.assignee]) }
  commit({ ...state, stats, tasks: state.tasks.filter((t) => t.id !== id) })
  if (!t0.demo) enqueueDel(id)
  if (t0.photos?.length) void deleteTaskPhotos(t0.photos)
}

export function addTemplate(t: Template) {
  commit({ ...state, templates: [...state.templates, t] })
}

export function removeTemplate(id: string) {
  commit({ ...state, templates: state.templates.filter((t) => t.id !== id || t.builtin) })
}

export function setProfile(who: Assignee, patch: Partial<Profile>) {
  commit({ ...state, profiles: { ...state.profiles, [who]: { ...state.profiles[who], ...patch } } })
}

/** Дата создания пары (из Supabase) — для «в паре с … · с даты» */
export function setPairSince(dateYmd: string) {
  if (state.pairSince !== dateYmd) commit({ ...state, pairSince: dateYmd })
}
