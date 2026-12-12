import { createClient } from '@supabase/supabase-js'

/** Клиент Supabase: анонимная сессия + realtime (M4). Ключи публичные по дизайну. */
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
)

/** Строка пары (таблица pairs) */
export interface PairRow {
  id: string
  code: string
  timezone: string
  usual_arrival: string
  created_at: string
}

/** Строка участника (таблица profiles) */
export interface ProfileRow {
  id: string
  pair_id: string | null
  display_name: string
  photo: string | null
  color: 'blue' | 'orange'
  reminder_minutes: number
  created_at: string
}

/** Человекочитаемое имя ошибки RPC */
export function rpcErrorName(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  if (msg.includes('pair_not_found')) return 'Пара с таким кодом не найдена'
  if (msg.includes('pair_full')) return 'В этой паре уже два участника'
  if (msg.includes('already_in_pair')) return 'Вы уже состоите в паре'
  if (msg.includes('name_required')) return 'Введите имя'
  if (msg.includes('not_authenticated')) return 'Нет сессии — перезайдите в приложение'
  if (msg.includes('network_timeout') || msg.includes('Failed to fetch'))
    return 'Сеть не отвечает — проверьте интернет и попробуйте ещё раз'
  return 'Не удалось выполнить операцию, попробуйте ещё раз'
}
