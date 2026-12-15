/* Push-уведомления для «Кисика» (M4).
   Подключается из sw.js через importScripts (см. vite.config.ts).
   payload — JSON: { title, body, url } */

self.addEventListener('push', (event) => {
  let data = { title: 'Кисик 🐱', body: 'Новое событие', url: './' }
  try {
    if (event.data) {
      const parsed = event.data.json()
      if (parsed && typeof parsed === 'object') data = { ...data, ...parsed }
    }
  } catch {
    // не-JSON payload — покажем текст как есть
    if (event.data) data.body = event.data.text()
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: 'kisik',
      data: { url: data.url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || './'

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      // Приложение уже открыто — подсветить существующее окно
      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus()
          if ('navigate' in client) await client.navigate(url)
          return
        }
      }
      // Закрыто — открыть заново
      await self.clients.openWindow(url)
    })(),
  )
})
