import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { setProfile } from '../lib/store'
import { disablePush, enablePush, pushStatus, type PushStatus } from '../lib/push'

interface Props {
  dark: boolean
  setDark: (v: boolean) => void
}

function Row({
  label,
  value,
  children,
}: {
  label: string
  value?: string
  children?: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3.5">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{label}</div>
        {value && <div className="mt-0.5 truncate text-xs text-ink2">{value}</div>}
      </div>
      {children}
    </div>
  )
}

function Stub({ text = 'появится в M6' }: { text?: string }) {
  return <span className="text-xs font-medium text-ink2">{text}</span>
}

export default function Settings({ dark, setDark }: Props) {
  const { pair, partner, me, saveProfile, leavePair, busy, actionError } = useAuth()
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [copied, setCopied] = useState(false)
  const [push, setPush] = useState<PushStatus | null>(null)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushError, setPushError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void pushStatus().then((s) => {
      if (alive) setPush(s)
    })
    return () => {
      alive = false
    }
  }, [])

  const togglePush = async () => {
    if (!pair || !me || pushBusy) return
    setPushBusy(true)
    setPushError(null)
    try {
      const r =
        push === 'granted-subscribed'
          ? await disablePush()
          : await enablePush(pair.id, me.id)
      setPush(r.status)
      if (!r.ok) {
        setPushError(
          r.error ||
            (r.status === 'denied'
              ? 'Уведомления запрещены — разрешите их для сайта в настройках браузера'
              : r.status === 'default'
                ? 'Разрешение не выдано'
                : 'Не удалось включить'),
        )
      }
    } finally {
      setPushBusy(false)
    }
  }

  const pushRow = () => {
    if (pushBusy) return <span className="text-xs text-ink2">Включаем…</span>
    if (push === null) return <span className="text-xs text-ink2">Проверяем…</span>
    if (push === 'unsupported')
      return <span className="text-xs text-ink2">Браузер не поддерживает</span>
    if (push === 'denied')
      return (
        <span className="text-xs font-semibold text-red-600 dark:text-red-400">
          Запрещены в браузере
        </span>
      )
    if (push === 'granted-subscribed')
      return (
        <button
          onClick={() => void togglePush()}
          disabled={pushBusy}
          className="rounded-full bg-ok px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
        >
          ✓ Включены · выключить
        </button>
      )
    return (
      <button
        onClick={() => void togglePush()}
        disabled={pushBusy}
        className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white shadow-md disabled:opacity-50"
      >
        Включить
      </button>
    )
  }

  const copyCode = async () => {
    if (!pair) return
    try {
      await navigator.clipboard.writeText(pair.code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // буфер недоступен — код виден на экране
    }
  }

  const saveName = async () => {
    const name = nameDraft.trim()
    if (name) {
      const ok = await saveProfile({ display_name: name })
      if (ok) {
        setProfile('me', { name })
        setEditingName(false)
      }
    } else {
      setEditingName(false)
    }
  }

  const doLeave = async () => {
    if (
      !window.confirm(
        'Выйти из пары? Дела останутся у партнёра, а вам понадобится новый код, чтобы вернуться.',
      )
    )
      return
    await leavePair()
  }

  return (
    <div>
      <h1 className="text-xl font-bold">Настройки</h1>

      <div className="mt-4 divide-y divide-line rounded-2xl border border-line bg-card">
        <Row label="Тема" value="Светлая или тёмная">
          <div className="flex overflow-hidden rounded-full border border-line text-xs font-semibold">
            <button
              onClick={() => setDark(false)}
              className={`px-3 py-1.5 transition-colors ${
                !dark ? 'bg-accent text-white' : 'text-ink2'
              }`}
            >
              ☀️ Светлая
            </button>
            <button
              onClick={() => setDark(true)}
              className={`px-3 py-1.5 transition-colors ${
                dark ? 'bg-accent text-white' : 'text-ink2'
              }`}
            >
              🌙 Тёмная
            </button>
          </div>
        </Row>

        {/* Имя */}
        {editingName ? (
          <div className="flex items-center gap-2 px-4 py-3">
            <input
              autoFocus
              className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              value={nameDraft}
              maxLength={30}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void saveName()}
              placeholder="Ваше имя"
            />
            <button
              onClick={() => void saveName()}
              disabled={busy}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              ✓
            </button>
          </div>
        ) : (
          <Row label="Имя" value={me?.display_name ?? 'Как вас называть в паре'}>
            <button
              onClick={() => {
                setNameDraft(me?.display_name ?? '')
                setEditingName(true)
              }}
              className="rounded-full border border-line px-3 py-1.5 text-xs font-bold text-ink2"
            >
              Изменить
            </button>
          </Row>
        )}

        <Row
          label="Обычное время прихода"
          value="Дедлайн по умолчанию для новых дел"
        >
          <Stub />
        </Row>
        <Row label="Напоминания" value="За сколько минут до дедлайна">
          <Stub />
        </Row>

        {/* Код пары */}
        <Row
          label="Код пары"
          value={
            partner
              ? `Пара: вы и ${partner.display_name}`
              : 'Партнёр ещё не подключился — передайте код'
          }
        >
          {pair && (
            <button
              onClick={() => void copyCode()}
              className="rounded-full border border-accent bg-accent/10 px-3 py-1.5 text-sm font-extrabold tracking-widest text-accent tabular-nums"
            >
              {copied ? '✓ Скопирован' : pair.code}
            </button>
          )}
        </Row>

        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold">Уведомления</div>
              <div className="mt-0.5 truncate text-xs text-ink2">
                {push === 'granted-subscribed'
                  ? 'Push включён — напоминания и новые дела'
                  : 'Push о новых делах и сообщениях'}
              </div>
              {pushError && (
                <div className="mt-1 text-xs font-semibold text-red-600 dark:text-red-400">
                  {pushError}
                </div>
              )}
            </div>
            {pushRow()}
          </div>
        </div>
      </div>

      {actionError && (
        <div className="mt-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
          {actionError}
        </div>
      )}

      <button
        onClick={() => void doLeave()}
        disabled={busy}
        className="mt-4 w-full rounded-2xl border border-red-200 bg-card px-4 py-3 text-sm font-bold text-red-600 disabled:opacity-50 dark:border-red-900 dark:text-red-400"
      >
        Выйти из пары
      </button>

      <p className="mt-6 text-center text-xs text-ink2">
        Кисик 🐱 v0.2 · дела для двоих · Санкт-Петербург
      </p>
    </div>
  )
}
