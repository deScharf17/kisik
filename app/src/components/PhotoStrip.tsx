import { useRef, useState, type ChangeEvent } from 'react'
import { MAX_PHOTOS, deleteTaskPhotos, photoUrl, uploadTaskPhoto } from '../lib/photos'

interface Props {
  pairId: string
  taskId: string
  photos: string[]
  onChange: (paths: string[]) => void
}

/**
 * Лента фото дела: до 3 снимков, тап — на весь экран, в просмотре — удалить.
 * Загрузка идёт сразу после выбора (сжатие → Storage), путь кладётся в задачу.
 */
export default function PhotoStrip({ pairId, taskId, photos, onChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState<number | null>(null)

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = '' // один и тот же файл можно выбрать повторно
    if (files.length === 0 || busy) return
    setError('')
    setBusy(true)
    const added: string[] = []
    for (const f of files) {
      if (photos.length + added.length >= MAX_PHOTOS) break
      const path = await uploadTaskPhoto(pairId, taskId, f)
      if (path) added.push(path)
    }
    setBusy(false)
    if (added.length === 0) {
      setError('Не получилось загрузить фото — попробуйте ещё раз')
    } else {
      onChange([...photos, ...added])
      if (added.length < files.length) {
        setError(`Больше ${MAX_PHOTOS} фото к делу не прикрепить`)
      }
    }
  }

  const remove = (i: number) => {
    const path = photos[i]
    onChange(photos.filter((_, idx) => idx !== i))
    setViewing(null)
    void deleteTaskPhotos([path])
  }

  const current = viewing !== null ? photos[viewing] : undefined

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <button
            key={p}
            onClick={() => setViewing(i)}
            aria-label={`Фото ${i + 1}, открыть`}
            className="h-16 w-16 overflow-hidden rounded-xl border border-line bg-surface"
          >
            <img src={photoUrl(p)} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            aria-label="Прикрепить фото"
            className="flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-xl border-[1.5px] border-dashed border-line bg-card text-ink2 transition-colors disabled:opacity-50"
          >
            <span className="text-lg leading-none">{busy ? '⏳' : '📎'}</span>
            <span className="text-[10px] font-bold">{busy ? 'Идёт…' : 'Фото'}</span>
          </button>
        )}
      </div>
      {error && <div className="mt-1.5 text-xs text-red-600 dark:text-red-400">{error}</div>}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={pick}
      />

      {current && (
        <div
          onClick={() => setViewing(null)}
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/95 p-4"
        >
          <img
            src={photoUrl(current)}
            alt=""
            className="max-h-[78vh] max-w-full rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <div className="mt-4 flex gap-3" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setViewing(null)}
              className="rounded-2xl bg-white/15 px-5 py-2.5 text-sm font-bold text-white"
            >
              Закрыть
            </button>
            <button
              onClick={() => viewing !== null && remove(viewing)}
              className="rounded-2xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white"
            >
              🗑 Удалить
            </button>
          </div>
        </div>
      )}
    </>
  )
}
