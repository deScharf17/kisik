import type { PersonStats } from './types'

export interface Achievement {
  id: string
  emoji: string
  title: string
  desc: string
  goal: number
  value: (s: PersonStats) => number
}

/** Достижения считаются из статистики участника (см. store) */
export const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'snab',
    emoji: '🏪',
    title: 'Снабженец',
    desc: '7 раз выполнил общую задачу «Купить продукты»',
    goal: 7,
    value: (s) => s.byTitle['Купить продукты'] ?? 0,
  },
  {
    id: 'dishes',
    emoji: '🍽',
    title: 'Посудомойка',
    desc: '10 раз выполнил «Помыть посуду»',
    goal: 10,
    value: (s) => s.byTitle['Помыть посуду'] ?? 0,
  },
  {
    id: 'owl',
    emoji: '🦉',
    title: 'Сова',
    desc: 'Выполнил дело после 23:00',
    goal: 1,
    value: (s) => s.lateNight,
  },
  {
    id: 'catlover',
    emoji: '🐈',
    title: 'Котолюб',
    desc: '30 кошачьих дел',
    goal: 30,
    value: (s) => s.byType.cat,
  },
  {
    id: 'sprint',
    emoji: '⚡',
    title: 'Оперативник',
    desc: '5 дел за один день',
    goal: 5,
    value: (s) => s.perDayMax,
  },
  {
    id: 'streak',
    emoji: '💪',
    title: 'Без просрочек',
    desc: '14 дней подряд без опозданий',
    goal: 14,
    value: (s) => s.streak,
  },
  {
    id: 'white',
    emoji: '🧹',
    title: 'Белоснежка',
    desc: 'Убрать все 4 зоны за один день',
    goal: 4,
    value: (s) => Math.max(0, ...Object.values(s.cleanRooms).map((r) => r.length)),
  },
  {
    id: 'repeat',
    emoji: '🔁',
    title: 'Пунктир',
    desc: '20 дел-повторов выполнено',
    goal: 20,
    value: (s) => s.repeatsDone,
  },
]
