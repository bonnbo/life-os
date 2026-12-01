/// <reference lib="webworker" />
/**
 * Service worker: offline app shell + notification clicks.
 * Built by vite-plugin-pwa (injectManifest) – `self.__WB_MANIFEST` is
 * replaced with the list of hashed build assets at build time.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'

declare const self: ServiceWorkerGlobalScope

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
// All navigations are served by the cached app shell (the app uses hash routing).
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))
// OCR engine + Thai/English language data: downloaded on first slip scan, then served from cache (offline too)
registerRoute(({ url }) => url.origin === self.location.origin && url.pathname.includes('/ocr/'), new CacheFirst({ cacheName: 'ocr-v1' }))

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data?.url as string) || './', self.registration.scope).href
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of wins) {
        if (w.url.startsWith(self.registration.scope)) {
          await w.focus()
          await (w as WindowClient).navigate(target).catch(() => w.postMessage({ type: 'NAVIGATE', url: target }))
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})
