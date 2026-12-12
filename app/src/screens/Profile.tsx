import { useRef, useState } from 'react'
import { useAppState, setProfile } from '../lib/store'
import { useAuth } from '../lib/auth'
import { ACHIEVEMENTS } from '../lib/achievements'
import type { Assignee } from '../lib/types'

interface Props {
  who: Assignee
  onClose: () => void
}

/** Читаем фото, обрезаем в квадрат 256×256 и жмём в JPEG — чтобы не забить localStorage */
function readPhoto(file: File, cb: (dataUrl: string) => void) {
  const reader = new FileReader()
  reader.onload = () => {
    const img = new Image()
    img.onload = () => {
      const size = 256
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const min = Math.min(img.width, img.height)
      ctx.drawImage(
        img,
        (img.width - min) / 2,
        (img.height - min) / 2,
        min,
        min,
        0,
        0,
        size,
        size,
      )
      cb(canvas.toDataURL('image/jpeg', 0.8))
    }
    img.src = String(reader.result)
  }
  reader.readAsDataURL(file)
}

export default function ProfileScreen({ who, onClose }: Props) {
  const { profiles, stats, pairSince } = useAppState()
  const { saveProfile, busy } = useAuth()
  const [viewing, setViewing] = useState<Assignee>(who)
  const [edit, setEdit] = useState(false)
  const [saved, setSaved] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const p = profiles[viewing]
  const s = stats[viewing]
  const isMine = viewing === 'me'
  const otherName = profiles[viewing === 'me' ? 'partner' : 'me'].name
  const pct = s.done ? Math.round((s.onTime / s.done) * 100) : 100
  const sinceDate = new Date(`${pairSince}T00:00:00`)
  const since = `${sinceDate.getDate()}.${sinceDate.getMonth() + 1}.${sinceDate.getFullYear()}`
  const openCount = ACHIEVEMENTS.filter((a) => a.value(s) >= a.goal).length

  const onPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file)
      readPhoto(file, (dataUrl) => {
        setProfile(viewing, { photo: dataUrl })
        void saveProfile({ photo: dataUrl })
      })
    e.target.value = ''
  }

  const flashSaved = () => {
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1500)
  }

  return (
    <div className="sheet-in fixed inset-0 z-50 flex flex-col bg-surface text-ink">
      <header className="flex items-center justify-between border-b border-line bg-card px-4 py-3">
        <button
          onClick={onClose}
          aria-label="Назад"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-surface text-ink2"
        >
          ←
        </button>
        <div className="text-[15.5px] font-bold">Профиль</div>
        {isMine ? (
          <button
            onClick={() => setEdit((v) => !v)}
            aria-label="Редактировать профиль"
            className={`flex h-9 w-9 items-center justify-center rounded-full ${
              edit ? 'bg-accent text-white' : 'bg-surface text-ink2'
            }`}
          >
            ✎
          </button>
        ) : (
          <span className="w-9" />
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-4 pt-3 pb-8">
        {/* Переключатель: партнёр / свой */}
        <div className="flex gap-2">
          <button
            onClick={() => setViewing('partner')}
            className={`flex-1 rounded-xl border-[1.5px] px-3 py-2.5 text-sm font-bold transition-colors ${
              viewing === 'partner'
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-card text-ink2'
            }`}
          >
            {profiles.partner.name} — партнёр
          </button>
          <button
            onClick={() => setViewing('me')}
            className={`flex-1 rounded-xl border-[1.5px] px-3 py-2.5 text-sm font-bold transition-colors ${
              viewing === 'me'
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-card text-ink2'
            }`}
          >
            Мой профиль
          </button>
        </div>

        {/* Герой */}
        <div className="mt-5 flex flex-col items-center text-center">
          <button
            onClick={() => isMine && fileRef.current?.click()}
            aria-label={isMine ? 'Сменить фото' : 'Фото участника'}
            className={`relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full text-4xl font-bold text-white ${
              p.color === 'blue'
                ? 'bg-gradient-to-br from-[#3B82F6] to-[#60A5FA]'
                : 'bg-gradient-to-br from-[#F97316] to-[#FB923C]'
            }`}
          >
            {p.photo ? (
              <img src={p.photo} alt="" className="h-full w-full object-cover" />
            ) : (
              p.name.slice(0, 1)
            )}
            {isMine && (
              <span className="absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full border-[2.5px] border-surface bg-accent text-[13px]">
                📷
              </span>
            )}
          </button>
          <div className="mt-3 text-xl font-extrabold">{p.name}</div>
          <div className="mt-0.5 text-xs text-ink2">
            в паре с {otherName} · с {since}
          </div>
        </div>

        {/* Статистика */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-card p-3 text-center shadow-sm">
            <div className="text-lg font-extrabold">{s.done}</div>
            <div className="text-[11px] text-ink2">выполнено</div>
          </div>
          <div className="rounded-xl bg-card p-3 text-center shadow-sm">
            <div className="text-lg font-extrabold">{pct}%</div>
            <div className="text-[11px] text-ink2">вовремя</div>
          </div>
          <div className="rounded-xl bg-card p-3 text-center shadow-sm">
            <div className="text-lg font-extrabold">{s.streak}</div>
            <div className="text-[11px] text-ink2">серия дней</div>
          </div>
        </div>

        {/* Правка имени и фото (только свой профиль) */}
        {isMine && edit && (
          <div className="mt-4 rounded-xl border border-dashed border-line bg-card p-3">
            <div className="flex gap-2">
              <input
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                value={p.name}
                maxLength={30}
                onChange={(e) => setProfile('me', { name: e.target.value })}
                onBlur={() => {
                  const name = p.name.trim()
                  if (name) {
                    void saveProfile({ display_name: name }).then((ok) => ok && flashSaved())
                  }
                }}
                placeholder="Ваше имя"
              />
              <button
                onClick={() => fileRef.current?.click()}
                className="shrink-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold"
              >
                📷 Фото
              </button>
            </div>
            <div className="mt-1.5 h-4 text-xs font-semibold text-ok">
              {saved ? '✓ Сохранено' : busy ? 'Сохранение…' : ''}
            </div>
          </div>
        )}

        {/* Достижения */}
        <div className="mt-5 mb-2 flex items-center gap-2 text-[13.5px] font-bold">
          🏆 Достижения
          <span className="text-[11.5px] font-medium text-ink2">
            — {openCount} из {ACHIEVEMENTS.length} открыто
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {ACHIEVEMENTS.map((a) => {
            const v = a.value(s)
            const unlocked = v >= a.goal
            const started = v > 0
            return (
              <div
                key={a.id}
                className={`relative rounded-xl p-3 ${
                  unlocked
                    ? 'border-[1.5px] border-accent bg-gradient-to-br from-accent/15 to-accent2/10'
                    : started
                      ? 'bg-card shadow-sm'
                      : 'bg-card opacity-60 shadow-sm'
                }`}
              >
                {unlocked && (
                  <span className="absolute top-2 right-2.5 text-sm font-bold text-ok">✓</span>
                )}
                {!started && <span className="absolute top-2 right-2.5 text-xs">🔒</span>}
                <div className="text-xl">{a.emoji}</div>
                <div className="mt-1 text-[13px] font-bold">{a.title}</div>
                <div className="mt-0.5 text-[11px] leading-tight text-ink2">{a.desc}</div>
                {started && !unlocked && (
                  <>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-accent to-accent2"
                        style={{ width: `${Math.min(100, Math.round((v / a.goal) * 100))}%` }}
                      />
                    </div>
                    <div className="mt-1 text-[10.5px] font-bold text-ink2">
                      {v} / {a.goal}
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>

        <p className="mt-5 text-center text-xs text-ink2">
          Достижения считаются из вашей статистики.
          <br />
          Фото и имя каждый меняет в своём профиле — партнёр их только видит.
        </p>
      </div>

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
    </div>
  )
}
