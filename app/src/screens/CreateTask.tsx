import { useRef, useState } from 'react'
import { useAppState, addTask, addTemplate, removeTemplate, uid } from '../lib/store'
import {
  TYPES,
  kindForType,
  typeInfo,
  ymd,
  WEEK_DAYS,
  recurrenceLabel,
  type Assignee,
  type Task,
  type TaskType,
} from '../lib/types'
import { CLEAN_TITLE, EMOJI_PICKER, ROOMS, cleanTaskTitle } from '../lib/templates'
import type { Template } from '../lib/types'
import { useAuth } from '../lib/auth'
import { deleteTaskPhotos } from '../lib/photos'
import PhotoStrip from '../components/PhotoStrip'

/** M6: заменим на «обычное время прихода» из настроек */
const DEFAULT_TIME = '19:00'

interface Props {
  onClose: () => void
}

export default function CreateTask({ onClose }: Props) {
  const { templates, profiles } = useAppState()
  const { me } = useAuth()
  const [type, setType] = useState<TaskType>('shared')
  const [assignee, setAssignee] = useState<Assignee>(typeInfo('shared').defaultAssignee)
  const [emoji, setEmoji] = useState('📌')
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState(() => ymd(new Date()))
  const [dueTime, setDueTime] = useState(DEFAULT_TIME)
  const [comment, setComment] = useState('')
  const [remember, setRemember] = useState(true)
  const [rooms, setRooms] = useState<string[]>(() => ['Кухня'])
  const [repeat, setRepeat] = useState(false)
  const [freq, setFreq] = useState<'daily' | 'weekly'>('daily')
  const [days, setDays] = useState<number[]>([])
  // id дела нужен заранее: фото грузятся в Storage до создания дела
  const [taskId] = useState(() => uid())
  const [photos, setPhotos] = useState<string[]>([])
  const submittedRef = useRef(false)
  const titleRef = useRef<HTMLInputElement>(null)

  /** Закрытие без создания: залитые фото удаляем, чтобы не копились впустую */
  const cancel = () => {
    if (!submittedRef.current && photos.length) void deleteTaskPhotos(photos)
    onClose()
  }

  const kind = kindForType(type)
  const suggestions = templates.filter((t) => t.kind === kind)
  const trimmed = title.trim()
  const showRooms = trimmed === CLEAN_TITLE
  const exists = suggestions.some((t) => t.title.toLowerCase() === trimmed.toLowerCase())
  const showRemember = !!trimmed && !exists && !showRooms
  const canSubmit =
    !!trimmed &&
    (!showRooms || rooms.length > 0) &&
    (!repeat || freq === 'daily' || days.length > 0)
  const notToday = dueDate !== ymd(new Date())

  const pickType = (t: TaskType) => {
    setType(t)
    setAssignee(typeInfo(t).defaultAssignee) // вид подставляет исполнителя
  }

  const fill = (t: Template) => {
    setTitle(t.title)
    setEmoji(t.emoji)
    if (t.title === CLEAN_TITLE) setRooms(['Кухня'])
    titleRef.current?.focus()
  }

  const toggleRoom = (r: string) =>
    setRooms((rs) => (rs.includes(r) ? rs.filter((x) => x !== r) : [...rs, r]))

  const submit = () => {
    if (!canSubmit) return
    submittedRef.current = true
    if (showRemember && !exists) {
      addTemplate({ id: uid(), emoji, title: trimmed, kind, builtin: false })
    }
    const task: Task = {
      id: taskId,
      emoji,
      title: showRooms ? cleanTaskTitle(rooms) : trimmed,
      type,
      assignee,
      dueDate,
      dueTime,
      comment: comment.trim(),
      rooms: showRooms ? rooms : undefined,
      photos: photos.length ? photos : undefined,
      recurrence: repeat
        ? freq === 'daily'
          ? { freq: 'daily' }
          : { freq: 'weekly', days: [...days].sort((a, b) => a - b) }
        : undefined,
      status: 'new',
      createdAt: new Date().toISOString(),
    }
    addTask(task)
    onClose()
  }

  const label = 'text-[13.5px] font-bold mb-2'
  const hint = 'font-medium text-ink2'
  const input =
    'w-full rounded-xl border-[1.5px] border-line bg-card px-3 py-2.5 text-sm text-ink outline-none focus:border-accent'

  return (
    <div className="sheet-in fixed inset-0 z-50 flex flex-col bg-surface text-ink">
      <header className="flex items-center justify-between border-b border-line bg-card px-4 py-3">
        <button
          onClick={cancel}
          aria-label="Закрыть"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-surface text-ink2"
        >
          ✕
        </button>
        <div className="text-[15.5px] font-bold">Новое дело</div>
        <span className="w-9" />
      </header>

      <div className="flex-1 overflow-y-auto px-4 pt-1.5 pb-6">
        {/* Вид */}
        <div className={`${label} mt-4`}>
          Вид задачи <span className="text-accent2">*</span>{' '}
          <span className={hint}>— подставляет исполнителя</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {TYPES.map((t) => (
            <button
              key={t.id}
              onClick={() => pickType(t.id)}
              className={`flex items-center gap-2 rounded-xl border-[1.5px] px-3 py-2.5 text-sm font-semibold transition-colors ${
                type === t.id
                  ? 'border-accent bg-accent/10 text-accent'
                  : 'border-line bg-card text-ink'
              }`}
            >
              <span>{t.emoji}</span>
              {t.label}
            </button>
          ))}
        </div>

        {/* Подсказки */}
        <div className={`${label} mt-5`}>
          Подсказки <span className={hint}>— тап заполняет значок и название</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {suggestions.map((t) => (
            <span key={t.id} className="relative inline-flex">
              <button
                onClick={() => fill(t)}
                className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                  trimmed === t.title
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-line bg-card text-ink'
                }`}
              >
                <span>{t.emoji}</span>
                {t.title}
              </button>
              {!t.builtin && (
                <button
                  onClick={() => removeTemplate(t.id)}
                  aria-label={`Удалить подсказку «${t.title}»`}
                  className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-ink2 text-[11px] font-bold text-white"
                >
                  ×
                </button>
              )}
            </span>
          ))}
          <button
            onClick={() => {
              setTitle('')
              setEmoji('📌')
              titleRef.current?.focus()
            }}
            className="rounded-full border-[1.5px] border-dashed border-line bg-card px-3 py-1.5 text-[13px] font-bold text-ink2"
          >
            + Своя
          </button>
        </div>

        {/* Комнаты (уборка) */}
        {showRooms && (
          <>
            <div className={`${label} mt-5`}>
              Комнаты <span className={hint}>— можно несколько</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {ROOMS.map((r) => (
                <button
                  key={r}
                  onClick={() => toggleRoom(r)}
                  className={`rounded-full border-[1.5px] px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                    rooms.includes(r)
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-line bg-card text-ink'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className="mt-1.5 text-xs text-ink2">
              {rooms.length > 0 ? (
                <>
                  Будет <b className="text-ink">одно дело</b>: {cleanTaskTitle(rooms)}
                </>
              ) : (
                <b className="text-red-600 dark:text-red-400">Отметьте хотя бы одну комнату</b>
              )}
            </div>
          </>
        )}

        {/* Значок */}
        <div className={`${label} mt-5`}>
          Значок <span className="text-accent2">*</span>{' '}
          <span className={hint}>— выбран: {emoji}</span>
        </div>
        <div className="grid max-h-32 grid-cols-8 gap-1.5 overflow-y-auto pr-1">
          {EMOJI_PICKER.map((e) => (
            <button
              key={e}
              onClick={() => setEmoji(e)}
              aria-label={`Значок ${e}`}
              className={`flex h-9 items-center justify-center rounded-lg border-[1.5px] bg-card text-lg transition-colors ${
                emoji === e ? 'border-accent bg-accent/10' : 'border-transparent'
              }`}
            >
              {e}
            </button>
          ))}
        </div>

        {/* Название */}
        <div className={`${label} mt-5`}>
          Название <span className="text-accent2">*</span>
        </div>
        <input
          ref={titleRef}
          className={input}
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Что нужно сделать?"
        />

        {/* Исполнитель */}
        <div className={`${label} mt-5`}>
          Исполнитель <span className="text-accent2">*</span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setAssignee('me')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] px-3 py-2.5 text-sm font-bold transition-colors ${
              assignee === 'me'
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-card text-ink2'
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                assignee === 'me'
                  ? 'bg-white'
                  : profiles.me.color === 'blue'
                    ? 'c-blue'
                    : 'c-orange'
              }`}
            />
            {profiles.me.name} (я)
          </button>
          <button
            onClick={() => setAssignee('partner')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] px-3 py-2.5 text-sm font-bold transition-colors ${
              assignee === 'partner'
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-card text-ink2'
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                assignee === 'partner'
                  ? 'bg-white'
                  : profiles.partner.color === 'blue'
                    ? 'c-blue'
                    : 'c-orange'
              }`}
            />
            {profiles.partner.name}
          </button>
        </div>
        <div className="mt-1.5 text-xs text-ink2">
          Вид сам подставил исполнителя — имена из профилей, переключить можно всегда.
        </div>

        {/* Срок */}
        <div className={`${label} mt-5`}>
          Срок <span className="text-accent2">*</span>
        </div>
        <div className="flex gap-2">
          <input
            type="date"
            className={input}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <input
            type="time"
            className={input}
            value={dueTime}
            onChange={(e) => setDueTime(e.target.value)}
          />
        </div>
        <div className="mt-1.5 text-xs text-ink2">
          {notToday
            ? 'Не на сегодня — дело появится в списке в нужный день.'
            : `По умолчанию — сегодня в ${DEFAULT_TIME} («обычное время прихода» — настроим в настройках).`}
        </div>

        {/* Повтор */}
        <label className="mt-5 flex cursor-pointer items-center gap-2.5 rounded-xl border border-dashed border-line bg-card px-3 py-2.5">
          <input
            type="checkbox"
            checked={repeat}
            onChange={(e) => setRepeat(e.target.checked)}
            className="h-4 w-4 accent-accent"
          />
          <span className="text-[13px] font-bold">🔁 Повторять регулярно</span>
        </label>

        {repeat && (
          <div className="mt-2 rounded-xl border border-line bg-card p-3">
            <div className="flex gap-2">
              <button
                onClick={() => setFreq('daily')}
                className={`flex-1 rounded-full border-[1.5px] px-3 py-2 text-[13px] font-semibold transition-colors ${
                  freq === 'daily'
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-line bg-surface text-ink'
                }`}
              >
                ☀️ Ежедневно
              </button>
              <button
                onClick={() => setFreq('weekly')}
                className={`flex-1 rounded-full border-[1.5px] px-3 py-2 text-[13px] font-semibold transition-colors ${
                  freq === 'weekly'
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-line bg-surface text-ink'
                }`}
              >
                📅 По дням недели
              </button>
            </div>

            {freq === 'weekly' && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {WEEK_DAYS.map((d) => (
                  <button
                    key={d.n}
                    onClick={() =>
                      setDays((ds) =>
                        ds.includes(d.n) ? ds.filter((x) => x !== d.n) : [...ds, d.n],
                      )
                    }
                    className={`rounded-full border-[1.5px] px-2.5 py-1.5 text-xs font-bold transition-colors ${
                      days.includes(d.n)
                        ? 'border-accent bg-accent/10 text-accent'
                        : 'border-line bg-surface text-ink2'
                    }`}
                  >
                    {d.short}
                  </button>
                ))}
              </div>
            )}

            <div className="mt-2.5 text-xs text-ink2">
              {freq === 'daily' ? (
                <>Будет появляться каждый день в {dueTime} (время из поля «Срок»).</>
              ) : days.length > 0 ? (
                <>
                  Будет появляться: {recurrenceLabel({ freq: 'weekly', days })} в {dueTime}.
                </>
              ) : (
                <b className="text-red-600 dark:text-red-400">Отметьте дни недели</b>
              )}
            </div>
          </div>
        )}

        {/* Комментарий */}
        <div className={`${label} mt-5`}>
          Комментарий <span className={hint}>— необязательно</span>
        </div>
        <textarea
          className={`${input} resize-none`}
          rows={2}
          maxLength={1000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Например: молоко, сыр, кофе"
        />

        {/* Фото */}
        {me?.pair_id && (
          <>
            <div className={`${label} mt-5`}>
              Фото <span className={hint}>— до 3, необязательно</span>
            </div>
            <PhotoStrip
              pairId={me.pair_id}
              taskId={taskId}
              photos={photos}
              onChange={setPhotos}
            />
          </>
        )}

        {/* Запомнить */}
        {showRemember && (
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-dashed border-line bg-card px-3 py-2.5">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span className="text-[13px] leading-snug">
              <b>⭐ Запомнить как подсказку</b>
              <span className="block text-xs text-ink2">
                Появится в списке подсказок вида «{TYPES.find((t) => t.id === type)?.label}»
              </span>
            </span>
          </label>
        )}
      </div>

      <div className="border-t border-line bg-card px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <button
          onClick={submit}
          disabled={!canSubmit}
          className="w-full rounded-2xl bg-accent px-4 py-3.5 text-[15.5px] font-bold text-white shadow-lg transition-opacity disabled:opacity-40"
        >
          Создать дело
        </button>
      </div>
    </div>
  )
}
