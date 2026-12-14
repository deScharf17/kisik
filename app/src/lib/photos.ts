import { supabase } from './supabase'

/**
 * Фото к задачам: сжатие на клиенте и загрузка в Supabase Storage.
 * Путь объекта: {pair_id}/{task_id}/{имя} — первый сегмент папки
 * сверяется с парой в RLS (см. миграцию 0003).
 */

export const MAX_PHOTOS = 3

/** Максимальная сторона и качество JPEG: ~100–300 КБ на фото */
const MAX_DIM = 1280
const QUALITY = 0.75

/** Сжимаем выбранное фото в JPEG (поворот EXIF учитывается) */
async function compress(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_DIM / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas_unavailable')
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', QUALITY),
  )
  if (!blob) throw new Error('compress_failed')
  return blob
}

/** Копирует файл в пару/дело; возвращает путь объекта или null при ошибке */
export async function uploadTaskPhoto(
  pairId: string,
  taskId: string,
  file: File,
): Promise<string | null> {
  try {
    const blob = await compress(file)
    const path = `${pairId}/${taskId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
    const { error } = await supabase.storage.from('task-photos').upload(path, blob, {
      contentType: 'image/jpeg',
      upsert: false,
    })
    if (error) {
      console.warn('photo upload failed —', error.message)
      return null
    }
    return path
  } catch (e) {
    console.warn('photo upload failed —', e)
    return null
  }
}

/** Публичная ссылка на фото (бакет public — без подписанных URL) */
export function photoUrl(path: string): string {
  return supabase.storage.from('task-photos').getPublicUrl(path).data.publicUrl
}

/** Удаляет фото (best-effort): при удалении дела и отмене загрузки */
export async function deleteTaskPhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return
  try {
    await supabase.storage.from('task-photos').remove(paths)
  } catch (e) {
    console.warn('photo delete failed —', e)
  }
}
