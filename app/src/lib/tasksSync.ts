import { supabase } from './supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Assignee, Message, Recurrence, Task, TaskStatus, TaskType } from './types'

/**
 * Синхронизация дел пары с Supabase (M3).
 *
 * Локальный стор — источник правды для интерфейса (мгновенные отклики),
 * сервер — общий список для обоих телефонов. Сетевые операции идут в
 * outbox в localStorage: если интернета нет, действия копятся и уходят
 * при следующем открытии/появлении сети.
 */

export type EventAction =
  | 'created'
  | 'started'
  | 'completed'
  | 'reopened'
  | 'cancelled'
  | 'rescheduled'
  | 'edited'

interface SyncCtx {
  pairId: string
  myId: string
  myColor: 'blue' | 'orange'
  partnerId: string | null
}

let ctx: SyncCtx | null = null

/** Вызывается из auth после загрузки пары; null — вышли из пары */
export function setSyncContext(c: SyncCtx | null) {
  if (ctx && (!c || ctx.pairId !== c.pairId)) {
    outbox = [] // очередь дел прошлой пары не должна уйти в новую
    save()
  }
  ctx = c
  if (c) connectRealtime(c.pairId)
  else disconnectRealtime()
}

export function clearSyncContext() {
  setSyncContext(null)
}

/* ──────────────────────────── realtime (M4) ──────────────────────────── */

type RemoteChange = 'tasks' | 'messages'
const changeListeners = new Set<(k: RemoteChange) => void>()

/**
 * Подписка на мгновенные изменения с сервера (Supabase Realtime).
 * Возвращает функцию отписки. Поллинг остаётся страховкой на случай,
 * если вебсокет не поднялся (сеть, прокси) — обновления всё равно придут.
 */
export function onRemoteChange(cb: (k: RemoteChange) => void): () => void {
  changeListeners.add(cb)
  return () => {
    changeListeners.delete(cb)
  }
}

function emitChange(k: RemoteChange) {
  for (const cb of changeListeners) cb(k)
}

let channel: RealtimeChannel | null = null
let channelPair: string | null = null

function connectRealtime(pairId: string) {
  if (channel && channelPair === pairId) return // уже подключены к этой паре
  disconnectRealtime()
  channelPair = pairId

  const ch = supabase.channel(`pair:${pairId}`)
  ch.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'tasks', filter: `pair_id=eq.${pairId}` },
    () => emitChange('tasks'),
  )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'messages', filter: `pair_id=eq.${pairId}` },
      () => emitChange('messages'),
    )
    .subscribe((status) => {
      // После (пере)подключения могли пропасть события — подтягиваем заново
      if (status === 'SUBSCRIBED') {
        emitChange('tasks')
        emitChange('messages')
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('realtime: канал не поднялся —', status)
      }
    })
  channel = ch
}

function disconnectRealtime() {
  if (channel) void supabase.removeChannel(channel)
  channel = null
  channelPair = null
}

/**
 * Push партнёру о действии (M4). Fire-and-forget: не сработало — не беда,
 * изменения всё равно синхронизируются, а поллинг/realtime обновят экран.
 * Свои устройства edge-функция не будит (фильтр по sender_id).
 */
export function notifyPartner(title: string, body: string, url = './'): void {
  if (!ctx) return
  void supabase.functions
    .invoke('send-push', { body: { title, body, url } })
    .then(({ error }) => {
      if (error) console.warn('push: не отправлено —', error.message)
    })
    .catch((e) => console.warn('push: не отправлено —', e))
}

/* ──────────────────────────── outbox ──────────────────────────── */

type Op =
  | { k: 'put'; t: Task }
  | { k: 'del'; id: string }
  | { k: 'ev'; id: string; taskId: string; action: EventAction }
  | { k: 'msg'; id: string; taskId?: string; text: string }

const OUTBOX_KEY = 'kisik-outbox-v1'

function loadOutbox(): Op[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as Op[]
    }
  } catch {
    // повреждённая очередь — не критично
  }
  return []
}

let outbox: Op[] = loadOutbox()

function save() {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox))
  } catch {
    // переполнение — подождём следующего вызова
  }
}

function genId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

function withTimeout<T>(p: PromiseLike<T>, ms = 10000): Promise<T> {
  return Promise.race([
    Promise.resolve(p),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('network_timeout')), ms),
    ),
  ])
}

export function enqueuePut(t: Task) {
  outbox = outbox.filter((o) => !(o.k === 'put' && o.t.id === t.id))
  outbox.push({ k: 'put', t })
  save()
  void flush()
}

export function enqueueDel(id: string) {
  outbox = outbox.filter(
    (o) =>
      !((o.k === 'put' && o.t.id === id) ||
        (o.k === 'del' && o.id === id) ||
        (o.k === 'ev' && o.taskId === id)),
  )
  outbox.push({ k: 'del', id })
  save()
  void flush()
}

export function enqueueEvent(taskId: string, action: EventAction) {
  outbox.push({ k: 'ev', id: genId(), taskId, action })
  save()
  void flush()
}

/** Сообщение чата: возвращается сразу с pending для мгновенного эха */
export function sendMessage(text: string, taskId?: string): Message {
  const m: Message = {
    id: genId(),
    sender: 'me',
    taskId,
    text: text.trim(),
    at: new Date().toISOString(),
    pending: true,
  }
  outbox.push({ k: 'msg', id: m.id, taskId, text: m.text })
  save()
  void flush()
  // Пуш партнёру: сообщение или карточка-ссылка на дело
  notifyPartner(
    taskId ? 'Ссылка на дело 📌' : 'Сообщение 💬',
    m.text || 'Прислал(а) карточку дела',
    './#/chat',
  )
  return m
}

/* ──────────────────────────── flush ──────────────────────────── */

let flushing = false
let rerun = false

/** Прогоняет очередь; при недоступной сети останавливается и ждёт повтора */
export async function flush(): Promise<void> {
  if (flushing) {
    rerun = true
    return
  }
  flushing = true
  try {
    while (true) {
      rerun = false
      while (outbox.length > 0) {
        const verdict = await runOp(outbox[0])
        if (verdict === 'retry') return // сеть лежит — повторим позже
        outbox.shift()
        save()
      }
      if (!rerun) break
    }
  } finally {
    flushing = false
  }
}

function isNetworkMsg(m: string): boolean {
  return /fetch|network|timeout|Failed|ECONN|AbortError/i.test(m)
}

async function runOp(op: Op): Promise<'done' | 'retry'> {
  const c = ctx
  if (!c) return 'done' // из пары вышли — отбрасываем
  try {
    let error: { message: string } | null
    if (op.k === 'put') {
      ;({ error } = await withTimeout(supabase.from('tasks').upsert(taskToRow(op.t, c))))
    } else if (op.k === 'del') {
      ;({ error } = await withTimeout(supabase.from('tasks').delete().eq('id', op.id)))
    } else if (op.k === 'msg') {
      ;({ error } = await withTimeout(
        supabase.from('messages').insert({
          id: op.id,
          pair_id: c.pairId,
          sender_id: c.myId,
          task_id: op.taskId ?? null,
          text: op.text,
        }),
      ))
    } else {
      ;({ error } = await withTimeout(
        supabase.from('task_events').insert({
          id: op.id,
          task_id: op.taskId,
          pair_id: c.pairId,
          actor_id: c.myId,
          action: op.action,
        }),
      ))
    }
    if (!error) return 'done'
    if (isNetworkMsg(error.message)) {
      console.warn('sync: сеть недоступна, повторим позже —', error.message)
      return 'retry'
    }
    // логическая ошибка (RLS, ограничения) — бессмысленно повторять
    console.error('sync: операция отброшена —', op.k, error.message)
    return 'done'
  } catch (e) {
    console.warn('sync: сеть недоступна, повторим позже —', e)
    return 'retry'
  }
}

/* ──────────────────────────── pull ──────────────────────────── */

interface TaskRow {
  id: string
  pair_id: string
  creator_id: string
  assignee_color: 'blue' | 'orange'
  emoji: string
  title: string
  type: TaskType
  due_date: string
  due_time: string
  comment: string
  rooms: string[] | null
  recurrence: Recurrence | null
  photos: string[] | null
  status: TaskStatus
  created_at: string
  completed_at: string | null
  counted_on_time: boolean | null
}

function taskToRow(t: Task, c: SyncCtx) {
  return {
    id: t.id,
    pair_id: c.pairId,
    creator_id: t.creator === 'partner' && c.partnerId ? c.partnerId : c.myId,
    assignee_color:
      t.assignee === 'me' ? c.myColor : c.myColor === 'blue' ? 'orange' : 'blue',
    emoji: t.emoji,
    title: t.title,
    type: t.type,
    due_date: t.dueDate,
    due_time: t.dueTime,
    comment: t.comment,
    rooms: t.rooms ?? null,
    recurrence: t.recurrence ?? null,
    photos: t.photos ?? null,
    status: t.status,
    created_at: t.createdAt,
    completed_at: t.completedAt ?? null,
    counted_on_time: t.countedOnTime ?? null,
  }
}

function rowToTask(r: TaskRow, c: SyncCtx): Task {
  return {
    id: r.id,
    emoji: r.emoji,
    title: r.title,
    type: r.type,
    assignee: r.assignee_color === c.myColor ? 'me' : 'partner',
    creator: r.creator_id === c.myId ? 'me' : 'partner',
    dueDate: r.due_date,
    dueTime: r.due_time.slice(0, 5),
    comment: r.comment ?? '',
    rooms: r.rooms ?? undefined,
    recurrence: r.recurrence ?? undefined,
    photos: r.photos ?? undefined,
    status: r.status,
    createdAt: r.created_at,
    completedAt: r.completed_at ?? undefined,
    countedOnTime: r.counted_on_time ?? undefined,
    synced: true,
  }
}

export interface HistoryItem {
  action: EventAction
  actor: Assignee
  at: string
}

/** История события дела (для карточки) */
export async function fetchHistory(taskId: string): Promise<HistoryItem[] | 'error'> {
  const c = ctx
  if (!c) return []
  try {
    const { data, error } = await withTimeout(
      supabase
        .from('task_events')
        .select('action, actor_id, created_at')
        .eq('task_id', taskId)
        .order('created_at', { ascending: true }),
    )
    if (error) throw new Error(error.message)
    return ((data ?? []) as { action: EventAction; actor_id: string; created_at: string }[]).map(
      (r) => ({
        action: r.action,
        actor: r.actor_id === c.myId ? 'me' : 'partner',
        at: r.created_at,
      }),
    )
  } catch (e) {
    console.warn('sync: история недоступна —', e)
    return 'error'
  }
}

interface MessageRow {
  id: string
  sender_id: string
  task_id: string | null
  text: string
  created_at: string
}

/**
 * Сообщения: общий чат (без аргумента) или обсуждение дела (с taskId).
 * Последние 200, по возрастанию. 'error' — сеть недоступна.
 *
 * Одна таблица на два треда, различаем их по text:
 *   task_id задан + text пустой  → карточка-ссылка в общем чате;
 *   task_id задан + text есть    → обсуждение дела.
 * Поэтому общий чат берёт и то и другое, а обсуждение — только с текстом.
 */
export async function fetchMessages(opts?: { taskId?: string }): Promise<Message[] | 'error'> {
  const c = ctx
  if (!c) return []
  try {
    let q = supabase.from('messages').select('*').eq('pair_id', c.pairId)
    q = opts?.taskId
      ? q.eq('task_id', opts.taskId).neq('text', '')
      : q.or('task_id.is.null,text.eq.')
    const { data, error } = await withTimeout(
      q.order('created_at', { ascending: false }).limit(200),
    )
    if (error) throw new Error(error.message)
    return ((data ?? []) as MessageRow[])
      .map((r) => ({
        id: r.id,
        sender: (r.sender_id === c.myId ? 'me' : 'partner') as Assignee,
        taskId: r.task_id ?? undefined,
        text: r.text,
        at: r.created_at,
      }))
      .reverse()
  } catch (e) {
    console.warn('sync: сообщения недоступны —', e)
    return 'error'
  }
}

/**
 * Полная синхронизация: сначала досылаем очередь, потом тянем серверный
 * список и возвращаем его слияние с локальным (для setTasks).
 * null — сервер недоступен, локальный список не трогаем.
 */
export async function syncNow(local: Task[]): Promise<Task[] | null> {
  const c = ctx
  if (!c) return null

  await flush()

  let remote: Task[]
  try {
    const { data, error } = await withTimeout(
      supabase
        .from('tasks')
        .select('*')
        .eq('pair_id', c.pairId)
        .order('due_date', { ascending: true }),
    )
    if (error) throw new Error(error.message)
    remote = ((data ?? []) as TaskRow[]).map((r) => rowToTask(r, c))
  } catch (e) {
    console.warn('sync: список дел недоступен —', e)
    return null
  }

  // Очередь могла пополниться, пока шёл запрос
  const pendingPuts = new Map(
    outbox.filter((o): o is { k: 'put'; t: Task } => o.k === 'put').map((o) => [o.t.id, o.t]),
  )
  const pendingDels = new Set(
    outbox.filter((o): o is { k: 'del'; id: string } => o.k === 'del').map((o) => o.id),
  )

  if (remote.length === 0) {
    // Сервер пуст (новая пара): локальный список уходит целиком — включая
    // демо-сид, чтобы оба телефона начали с одинакового списка. Флаг demo
    // снимается: дело теперь общее, его правки должны синхронизироваться
    const result: Task[] = []
    for (const t of local) {
      if (t.synced || pendingDels.has(t.id)) continue
      if (!pendingPuts.has(t.id)) enqueuePut(t)
      result.push(t.demo ? { ...t, demo: false } : t)
    }
    return result
  }

  const remoteIds = new Set(remote.map((r) => r.id))
  const result = remote.filter((r) => !pendingDels.has(r.id) && !pendingPuts.has(r.id))
  for (const t of pendingPuts.values()) result.push(t)

  // Локальные дела, которых ещё нет на сервере (созданы до M3 или офлайн)
  for (const t of local) {
    if (t.demo || remoteIds.has(t.id) || pendingPuts.has(t.id) || pendingDels.has(t.id)) continue
    if (t.synced) continue // было на сервере, теперь нет — партнёр удалил
    enqueuePut(t)
    result.push(t)
  }

  return result
}
