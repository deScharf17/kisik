import type { Template } from './types'

/** Подсказки-шаблоны по умолчанию (личный пул общий для видов «Личные» и «Партнёра») */
export const BUILTIN_TEMPLATES: Template[] = [
  // 🙋 Личные / 💝 Партнёра
  { id: 'b-pickup', emoji: '📦', title: 'Сходить на пункт выдачи', kind: 'personal', builtin: true },
  { id: 'b-meet', emoji: '🤝', title: 'Встретить после работы', kind: 'personal', builtin: true },
  { id: 'b-pharmacy', emoji: '💊', title: 'Сходить в аптеку', kind: 'personal', builtin: true },
  { id: 'b-bills', emoji: '📄', title: 'Оплатить счета', kind: 'personal', builtin: true },
  // 🏠 Общие
  { id: 'b-dishes', emoji: '🍽', title: 'Помыть посуду', kind: 'shared', builtin: true },
  { id: 'b-clean', emoji: '🧹', title: 'Сделать уборку', kind: 'shared', builtin: true },
  { id: 'b-trash', emoji: '🗑', title: 'Выкинуть мусор', kind: 'shared', builtin: true },
  { id: 'b-cook', emoji: '🍳', title: 'Приготовить еду', kind: 'shared', builtin: true },
  { id: 'b-groceries', emoji: '🛒', title: 'Купить продукты', kind: 'shared', builtin: true },
  // 🐈 Кошачьи
  { id: 'b-litter', emoji: '🚽', title: 'Поменять лоток', kind: 'cat', builtin: true },
  { id: 'b-food', emoji: '🥫', title: 'Купить корм', kind: 'cat', builtin: true },
  { id: 'b-feed', emoji: '🍖', title: 'Покормить', kind: 'cat', builtin: true },
  { id: 'b-play', emoji: '🎾', title: 'Поиграть', kind: 'cat', builtin: true },
]

/** Зоны для уборки: мультивыбор → одно дело «Уборка: кухня + санузел» */
export const ROOMS = ['Кухня', 'Коридор', 'Комната', 'Санузел']
export const CLEAN_TITLE = 'Сделать уборку'

export function cleanTaskTitle(rooms: string[]): string {
  return 'Уборка: ' + rooms.map((r) => r.toLowerCase()).join(' + ')
}

export const EMOJI_PICKER = [
  '🍽', '🍳', '🥘', '🍲', '🛒', '🛍', '📦', '🧺',
  '👕', '🛏', '🛁', '🚽', '🗑', '🧹', '🪟', '🪑',
  '🛋', '🔧', '💡', '💧', '📮', '🤝', '💊', '📄',
  '☎️', '🐾', '🐈', '🥫', '🍖', '🎾', '🧶', '🐟',
  '🦴', '☕', '🍞', '🥛', '🧀', '🥚', '🥬', '🎁',
  '⏰', '📌',
]
