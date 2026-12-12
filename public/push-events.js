self.addEventListener('activate', event => {
  // Retire les réponses Supabase conservées par les anciennes versions.
  event.waitUntil(caches.delete('supabase-cache'))
})

self.addEventListener('push', event => {
  if (!event.data) return
  const { title, body, url, tag } = event.data.json()
  if (typeof url !== 'string' || !/^\/invoices\/[^/?#]+$/.test(url)) return
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: '/pwa-192.png', tag, data: { url },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const path = event.notification.data?.url
  if (typeof path !== 'string' || !/^\/invoices\/[^/?#]+$/.test(path)) return
  const url = new URL(path, self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    const existing = windows.find(window => window.url === url)
    return existing ? existing.focus() : self.clients.openWindow(url)
  }))
})
