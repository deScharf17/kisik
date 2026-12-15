import { supabase } from './supabase'

/**
 * Web Push подписка (M4).
 *
 * Браузер (через Google Play services на Android) получает endpoint у
 * FCM и ключи шифрования; мы сохраняем их в push_subscriptions, а
 * отправка уходит только с сервера — приватный VAPID-ключ в браузер
 * не попадает (см. docs/03-architecture.md).
 */

export type PushStatus =
  | 'unsupported' // браузер/окружение без Web Push
  | 'default' // разрешение ещё не спрашивали
  | 'granted-subscribed' // разрешено и подписка активна
  | 'granted-unsubscribed' // разрешено, но подписки нет (нужно включить)
  | 'denied' // пользователь запретил уведомления

/** Проверяет, поддерживает ли окружение Web Push */
export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  )
}

export async function pushStatus(): Promise<PushStatus> {
  if (!pushSupported()) return 'unsupported'
  const perm = Notification.permission
  if (perm === 'denied') return 'denied'
  if (perm === 'default') return 'default'
  // Разрешено — проверяем, есть ли живая подписка
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, 4000)
    const sub = await reg.pushManager.getSubscription()
    return sub ? 'granted-subscribed' : 'granted-unsubscribed'
  } catch {
    return 'granted-unsubscribed'
  }
}

/** navigator.serviceWorker.ready может вечно ждать регистрации — ограничиваем */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('sw_not_ready')), ms),
    ),
  ])
}

/** base64url → Uint8Array для applicationServerKey */
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/**
 * Включает уведомления: спрашивает разрешение, оформляет подписку
 * и сохраняет её в БД. Требует pairId/profileId (свой профиль).
 */
export async function enablePush(
  pairId: string,
  profileId: string,
): Promise<{ ok: boolean; status: PushStatus; error?: string }> {
  if (!pushSupported()) return { ok: false, status: 'unsupported' }

  let perm: NotificationPermission
  try {
    perm = await Notification.requestPermission()
  } catch (e) {
    return {
      ok: false,
      status: 'default',
      error: `Браузер не спросил разрешение (${(e instanceof Error ? e.message : String(e)).slice(0, 60)})`,
    }
  }
  if (perm !== 'granted') {
    return {
      ok: false,
      status: perm === 'denied' ? 'denied' : 'default',
      error:
        perm === 'denied'
          ? 'Уведомления запрещены — разрешите их для сайта в настройках браузера'
          : 'Разрешение не выдано',
    }
  }

  // Этап 1: service worker + подписка у браузера (FCM)
  let sub: PushSubscription
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, 8000)
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(
        import.meta.env.VITE_VAPID_PUBLIC_KEY as string,
      ),
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.warn('push: подписка не оформлена —', e)
    return {
      ok: false,
      status: 'granted-unsubscribed',
      error:
        msg === 'sw_not_ready'
          ? 'Сервис не готов — обновите страницу и повторите'
          : `Браузер не смог подписаться (${msg.slice(0, 60)})`,
    }
  }

  // Этап 2: сохранение подписки на сервере.
  // Идём явным fetch с токеном из getSession(): в ошибке будет полный
  // ответ сервера (код + текст), а не только сообщение библиотеки.
  try {
    const json = sub.toJSON()
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, status: 'granted-unsubscribed', error: 'Пустая подписка' }
    }
    const row = {
      pair_id: pairId,
      profile_id: profileId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    }

    let res = await postSubscription(row)
    if (res.status === 401 || res.status === 403) {
      // Токен не подошёл/протух — обновляем сессию и повторяем один раз
      const { error: refreshErr } = await supabase.auth.refreshSession()
      if (!refreshErr) res = await postSubscription(row)
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}: ${res.body.slice(0, 120)}` + (await jwtDiag()))
    }

    return { ok: true, status: 'granted-subscribed' }
  } catch (e) {
    console.warn('push: подписка не сохранена —', e)
    // Откатываем локальную подписку, чтобы состояние не врало
    try {
      await sub.unsubscribe()
    } catch {
      // ignore
    }
    return {
      ok: false,
      status: 'granted-unsubscribed',
      error: `Сервер отклонил подписку (${(e instanceof Error ? e.message : String(e)).slice(0, 200)})`,
    }
  }
}

/** POST подписки с явным Authorization; возвращает код и тело ответа */
async function postSubscription(
  row: Record<string, unknown>,
): Promise<{ status: number; body: string }> {
  const { data } = await supabase.auth.getSession()
  const tok = data.session?.access_token
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12000)
  try {
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/push_subscriptions`,
      {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${tok ?? import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(row),
      },
    )
    const body = await res.text()
    return { status: res.status, body }
  } finally {
    clearTimeout(timer)
  }
}

/** Короткая диагностика токена для текста ошибки (роль и остаток жизни) */
async function jwtDiag(): Promise<string> {
  try {
    const { data } = await supabase.auth.getSession()
    const tok = data.session?.access_token
    if (!tok) return ' · [сессии нет]'
    const part = tok.split('.')[1] ?? ''
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)))
    const leftMin = Math.max(0, Math.round((payload.exp * 1000 - Date.now()) / 60000))
    return ` · [JWT role=${payload.role}, осталось ${leftMin} мин]`
  } catch {
    return ' · [диагностика недоступна]'
  }
}

/** Выключает уведомления: снимает подписку браузера и строку в БД */
export async function disablePush(): Promise<{
  ok: boolean
  status: PushStatus
  error?: string
}> {
  if (!pushSupported()) return { ok: false, status: 'unsupported' }
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, 8000)
    const sub = await reg.pushManager.getSubscription()
    if (sub) {
      const endpoint = sub.endpoint
      await sub.unsubscribe()
      const { error } = await supabase
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', endpoint)
      if (error) throw new Error(error.message)
    }
    return { ok: true, status: 'granted-unsubscribed' }
  } catch (e) {
    console.warn('push: отписка не прошла —', e)
    return { ok: false, status: 'granted-subscribed' }
  }
}
