export type TaskType = 'personal' | 'partner' | 'shared' | 'cat'
export type Assignee = 'me' | 'partner'
export type TaskStatus = 'new' | 'in_progress' | 'done' | 'cancelled'
export type TemplateKind = 'personal' | 'shared' | 'cat'

/** Регулярность дела (ТЗ FR-6): ежедневно или по дням недели (1=Пн … 7=Вс) */
export type Recurrence =
  | { freq: 'daily' }
  | { freq: 'weekly'; days: number[] }

export interface Task {
  id: string
  emoji: string
  title: string
  type: TaskType
  assignee: Assignee
  dueDate: string // YYYY-MM-DD
  dueTime: string // HH:MM
  comment: string
  rooms?: string[] // выбранные комнаты (для уборки)
  recurrence?: Recurrence // undefined = разовое дело
  creator?: Assignee // кто создал (правки/удаление — только у создателя); undefined = «я»
  photos?: string[] // пути в Storage {pair}/{task}/{file}, до 3 штук
  demo?: boolean // демо-сид: на сервер не синхронизируется
  synced?: boolean // уже был на сервере (при слиянии пропадение = удаление партнёром)
  status: TaskStatus
  createdAt: string
  completedAt?: string
  countedOnTime?: boolean
}

export interface Template {
  id: string
  emoji: string
  title: string
  kind: TemplateKind
  builtin: boolean
}

/** Сообщение чата пары: общее (без taskId) или обсуждение/ссылка на дело */
export interface Message {
  id: string
  sender: Assignee
  taskId?: string
  text: string
  at: string // ISO
  pending?: boolean // ещё не дошло до сервера
}

export interface Profile {
  name: string
  photo: string // dataURL; '' — показываем первую букву имени
  color: 'blue' | 'orange' // назначается паре: первый — синий, второй — оранжевый
}

export interface PersonStats {
  done: number
  onTime: number
  streak: number // серия дней без просрочек (пересчёт — M6)
  byTitle: Record<string, number>
  byType: Record<TaskType, number>
  lateNight: number // выполнено после 23:00
  perDay: Record<string, number>
  perDayMax: number
  cleanRooms: Record<string, string[]> // дата → убранные зоны за день
  repeatsDone: number // дела-повторы (заработает в M5)
}

export interface AppState {
  tasks: Task[]
  templates: Template[]
  profiles: Record<Assignee, Profile>
  stats: Record<Assignee, PersonStats>
  pairSince: string // YYYY-MM-DD
}

export interface TypeInfo {
  id: TaskType
  label: string
  emoji: string
  kind: TemplateKind
  defaultAssignee: Assignee
}

/** Виды задач: вид подставляет исполнителя, но поле всегда можно переключить */
export const TYPES: TypeInfo[] = [
  { id: 'personal', label: 'Личные', emoji: '🙋', kind: 'personal', defaultAssignee: 'me' },
  { id: 'partner', label: 'Партнёра', emoji: '💝', kind: 'personal', defaultAssignee: 'partner' },
  { id: 'shared', label: 'Общие', emoji: '🏠', kind: 'shared', defaultAssignee: 'partner' },
  { id: 'cat', label: 'Кошачьи', emoji: '🐈', kind: 'cat', defaultAssignee: 'partner' },
]

export const typeInfo = (t: TaskType): TypeInfo => TYPES.find((x) => x.id === t)!
export const kindForType = (t: TaskType): TemplateKind => typeInfo(t).kind

export const WEEK_DAYS = [
  { n: 1, short: 'Пн' },
  { n: 2, short: 'Вт' },
  { n: 3, short: 'Ср' },
  { n: 4, short: 'Чт' },
  { n: 5, short: 'Пт' },
  { n: 6, short: 'Сб' },
  { n: 7, short: 'Вс' },
]

/** Подпись регулярности для карточки: «Ежедневно» / «Пн, Ср, Пт» */
export function recurrenceLabel(r: Recurrence): string {
  if (r.freq === 'daily') return 'Ежедневно'
  return WEEK_DAYS.filter((d) => r.days.includes(d.n))
    .map((d) => d.short)
    .join(', ')
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
