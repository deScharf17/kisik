import { useState } from 'react'
import { useAuth } from '../lib/auth'

/** Экран входа: «Создать пару» → код; «Присоединиться» → ввод кода и имени (ТЗ FR-1) */
export default function Onboarding() {
  const { createPair, joinPair, busy, actionError } = useAuth()
  const [mode, setMode] = useState<'choose' | 'create' | 'join'>('choose')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [createdCode, setCreatedCode] = useState<string | null>(null)

  const trimmedName = name.trim()
  const trimmedCode = code.trim()
  const canCreate = trimmedName.length > 0 && !busy
  const canJoin = trimmedName.length > 0 && trimmedCode.length === 6 && !busy

  const doCreate = async () => {
    const newCode = await createPair(trimmedName)
    if (newCode) setCreatedCode(newCode)
  }

  const doJoin = async () => {
    const ok = await joinPair(trimmedCode, trimmedName)
    if (ok) window.location.hash = '#/today'
  }

  const copyCode = async () => {
    if (!createdCode) return
    try {
      await navigator.clipboard.writeText(createdCode)
    } catch {
      // буфер обмена недоступен — код и так на экране
    }
  }

  /* ── Экран «пара создана, ждём партнёра» ── */
  if (createdCode) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <div className="text-5xl">🐱</div>
        <h1 className="mt-4 text-xl font-extrabold">Пара создана!</h1>
        <p className="mt-1 text-sm text-ink2">
          Передайте этот код партнёру — он введёт его на своём телефоне
        </p>
        <button
          onClick={copyCode}
          className="mt-6 rounded-2xl border-[1.5px] border-accent bg-accent/10 px-8 py-4 text-4xl font-extrabold tracking-[0.3em] text-accent tabular-nums"
        >
          {createdCode}
        </button>
        <button
          onClick={copyCode}
          className="mt-3 text-sm font-semibold text-ink2 underline decoration-dotted"
        >
          Скопировать код
        </button>
        <button
          onClick={() => (window.location.hash = '#/today')}
          className="mt-8 w-full max-w-sm rounded-2xl bg-accent px-4 py-3.5 text-[15px] font-bold text-white shadow-lg"
        >
          Перейти к делам
        </button>
        <p className="mt-4 text-xs text-ink2">
          Код всегда можно посмотреть в Настройках → «Код пары»
        </p>
      </div>
    )
  }

  /* ── Экран выбора действия ── */
  if (mode === 'choose') {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <div className="text-5xl">🐱</div>
        <h1 className="mt-4 text-2xl font-extrabold">Кисик</h1>
        <p className="mt-1 text-sm text-ink2">Дела для двоих · Санкт-Петербург</p>

        <button
          onClick={() => setMode('create')}
          className="mt-10 w-full max-w-sm rounded-2xl bg-accent px-4 py-4 text-[15.5px] font-bold text-white shadow-lg transition-transform active:scale-[0.98]"
        >
          Создать пару
        </button>
        <button
          onClick={() => setMode('join')}
          className="mt-3 w-full max-w-sm rounded-2xl border-[1.5px] border-line bg-card px-4 py-4 text-[15.5px] font-bold text-ink transition-transform active:scale-[0.98]"
        >
          Присоединиться по коду
        </button>

        <p className="mt-8 max-w-xs text-xs leading-relaxed text-ink2">
          Один код — одна пара. Всё хранится только у вас, без регистрации и паролей.
        </p>
      </div>
    )
  }

  /* ── Форма имени (и кода при присоединении) ── */
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <button
          onClick={() => setMode('choose')}
          className="mb-6 text-sm font-semibold text-ink2"
        >
          ← Назад
        </button>
        <div className="text-center">
          <div className="text-4xl">{mode === 'create' ? '🐾' : '🔑'}</div>
          <h1 className="mt-3 text-xl font-extrabold">
            {mode === 'create' ? 'Создать пару' : 'Присоединиться'}
          </h1>
          <p className="mt-1 text-sm text-ink2">
            {mode === 'create'
              ? 'Придумайте имя — партнёр увидит его в делах'
              : 'Введите код с телефона партнёра и своё имя'}
          </p>
        </div>

        {mode === 'join' && (
          <div className="mt-6">
            <label className="text-[13.5px] font-bold">Код пары</label>
            <input
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="mt-2 w-full rounded-xl border-[1.5px] border-line bg-card px-3 py-3 text-center text-2xl font-extrabold tracking-[0.3em] text-ink outline-none focus:border-accent tabular-nums"
            />
          </div>
        )}

        <div className="mt-4">
          <label className="text-[13.5px] font-bold">Ваше имя</label>
          <input
            value={name}
            maxLength={30}
            onChange={(e) => setName(e.target.value)}
            placeholder="Например: Аня"
            className="mt-2 w-full rounded-xl border-[1.5px] border-line bg-card px-3 py-3 text-sm text-ink outline-none focus:border-accent"
          />
        </div>

        {actionError && (
          <div className="mt-4 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
            {actionError}
          </div>
        )}

        <button
          onClick={mode === 'create' ? doCreate : doJoin}
          disabled={mode === 'create' ? !canCreate : !canJoin}
          className="mt-6 w-full rounded-2xl bg-accent px-4 py-3.5 text-[15.5px] font-bold text-white shadow-lg transition-opacity disabled:opacity-40"
        >
          {busy ? 'Подключение…' : mode === 'create' ? 'Создать' : 'Войти в пару'}
        </button>
      </div>
    </div>
  )
}
