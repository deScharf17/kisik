import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase, rpcErrorName } from './supabase'
import type { PairRow, ProfileRow } from './supabase'
import { setProfile, setPairSince, replaceTasks, getTasks } from './store'
import { clearSyncContext, setSyncContext, syncNow, onRemoteChange } from './tasksSync'
import type { Assignee } from './types'

interface AuthState {
  /** false, пока первая сессия не восстановлена */
  ready: boolean
  /** фатальная ошибка (нет сети / анонимный вход недоступен) */
  error: string | null
  /** мой профиль; null — ещё не в паре (нужен экран входа) */
  me: ProfileRow | null
  /** профиль партнёра; null — пока не подключился */
  partner: ProfileRow | null
  pair: PairRow | null
  busy: boolean
  actionError: string | null
  /** Возвращает 6-значный код пары или null при ошибке */
  createPair: (name: string) => Promise<string | null>
  joinPair: (code: string, name: string) => Promise<boolean>
  leavePair: () => Promise<boolean>
  saveProfile: (patch: { display_name?: string; photo?: string | null }) => Promise<boolean>
  reload: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

/** Сетевой таймаут: если запрос к auth завис — показываем ошибку вместо вечного «Подключение…» */
function withTimeout<T>(p: PromiseLike<T>, ms = 10000): Promise<T> {
  return Promise.race([
    Promise.resolve(p),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('network_timeout')), ms),
    ),
  ])
}

/** Ответ RPC supabase-js */
interface RpcResult<T> {
  data: T | null
  error: { message: string } | null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [me, setMe] = useState<ProfileRow | null>(null)
  const [partner, setPartner] = useState<ProfileRow | null>(null)
  const [pair, setPair] = useState<PairRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const mounted = useRef(true)

  /** Подтягиваем строки профиля/пары и синхронизируем их в локальный стор (имя, фото, цвет) */
  const load = useCallback(async () => {
    let { data } = await withTimeout(supabase.auth.getUser())
    if (!data.user) {
      // Сессия мертва/отсутствует (например, сбой обновления токена) —
      // без этого запросы уходят анонимно и БД отвечает permission denied.
      const { error: signInErr } = await supabase.auth.signInAnonymously()
      if (signInErr) throw signInErr
      ;({ data } = await withTimeout(supabase.auth.getUser()))
    }
    const uid = data.user?.id
    if (!uid) {
      throw new Error('auth: не удалось получить пользователя')
    }

    const { data: rows, error: err } = await withTimeout(
      supabase.from('profiles').select('*').eq('id', uid),
    )
    if (err || !rows || rows.length === 0) {
      setMe(null)
      setPartner(null)
      setPair(null)
      return
    }

    const myRow = rows[0] as ProfileRow
    setMe(myRow)
    syncToStore(myRow, 'me')

    if (!myRow.pair_id) {
      clearSyncContext()
      setPartner(null)
      setPair(null)
      return
    }

    const [{ data: pairRows }, { data: members }] = await Promise.all([
      withTimeout(supabase.from('pairs').select('*').eq('id', myRow.pair_id)),
      withTimeout(supabase.from('profiles').select('*').eq('pair_id', myRow.pair_id)),
    ])

    const pairRow = (pairRows?.[0] as PairRow | undefined) ?? null
    setPair(pairRow)
    if (pairRow) setPairSince(pairRow.created_at.slice(0, 10))

    const other = ((members as ProfileRow[] | null) ?? []).find((m) => m.id !== uid) ?? null
    setPartner(other)
    if (other) syncToStore(other, 'partner')

    // M3: общие дела — ставим контекст синхронизации и тянем список
    setSyncContext({
      pairId: myRow.pair_id,
      myId: uid,
      myColor: myRow.color,
      partnerId: other?.id ?? null,
    })
    try {
      const merged = await syncNow(getTasks())
      if (merged) replaceTasks(merged)
    } catch (e) {
      console.warn('tasks sync failed', e) // офлайн — работаем на локальном списке
    }
  }, [])

  const syncToStore = (row: ProfileRow, who: Assignee) => {
    setProfile(who, { name: row.display_name, photo: row.photo ?? '', color: row.color })
  }

  // M3: вернулись в вкладку — подтягиваем свежий список дел
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void load().catch((e) => console.warn('reload failed', e))
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  // M4: партнёр что-то поменял — подтягиваем список сразу, без перезахода.
  // События приходят пачками (put + event), поэтому схлопываем их в один
  // перезапрос; свои правки тоже эхом возвращаются — слияние их не ломает.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = onRemoteChange((kind) => {
      if (kind !== 'tasks') return
      clearTimeout(timer)
      timer = setTimeout(() => {
        void syncNow(getTasks())
          .then((merged) => {
            if (merged) replaceTasks(merged)
          })
          .catch((e) => console.warn('realtime sync failed', e))
      }, 600)
    })
    return () => {
      clearTimeout(timer)
      off()
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    ;(async () => {
      try {
        // load() сам восстановит сессию: мёртвая/протухшая → новая анонимная
        await load()
      } catch (e) {
        console.error('auth init failed', e)
        setError(
          'Не удалось подключиться к серверу. Проверьте интернет и обновите страницу.',
        )
      } finally {
        if (mounted.current) setReady(true)
      }
    })()
    return () => {
      mounted.current = false
    }
  }, [load])

  const run = async (fn: () => Promise<boolean>): Promise<boolean> => {
    setBusy(true)
    setActionError(null)
    try {
      return await fn()
    } catch (e) {
      console.error('auth action failed', e)
      setActionError(rpcErrorName(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const createPair = async (name: string): Promise<string | null> => {
    setBusy(true)
    setActionError(null)
    try {
      const { data, error: rpcErr } = await withTimeout<RpcResult<string>>(
        supabase.rpc('create_pair', { p_name: name.trim() }),
      )
      if (rpcErr) throw new Error(rpcErr.message)
      await load()
      return typeof data === 'string' && data.length === 6 ? data : null
    } catch (e) {
      console.error('create pair failed', e)
      setActionError(rpcErrorName(e))
      return null
    } finally {
      setBusy(false)
    }
  }

  const joinPair = (code: string, name: string) =>
    run(async () => {
      const { error: rpcErr } = await withTimeout<RpcResult<string>>(
        supabase.rpc('join_pair', {
          p_code: code.trim(),
          p_name: name.trim(),
        }),
      )
      if (rpcErr) throw new Error(rpcErr.message)
      await load()
      return true
    })

  const leavePair = () =>
    run(async () => {
      const { error: rpcErr } = await supabase.rpc('leave_pair')
      if (rpcErr) throw new Error(rpcErr.message)
      await load()
      return true
    })

  const saveProfile = (patch: { display_name?: string; photo?: string | null }) =>
    run(async () => {
      if (!me) return false
      const { error: err } = await withTimeout(
        supabase.from('profiles').update(patch).eq('id', me.id),
      )
      if (err) throw new Error(err.message)
      await load()
      return true
    })

  const value: AuthState = {
    ready,
    error,
    me,
    partner,
    pair,
    busy,
    actionError,
    createPair,
    joinPair,
    leavePair,
    saveProfile,
    reload: load,
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used inside AuthProvider')
  return v
}
