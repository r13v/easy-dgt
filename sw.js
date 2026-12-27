// Офлайн-режим: весь сайт лежит в кэше. FILES (путь → хеш содержимого) подставляет сборка, см. vite.config.js.
// Хеш в ключе кэша, поэтому после обновления скачиваются только изменившиеся файлы.
const FILES = __FILES__
const CACHE = 'easy-dgt'
const key = (path) => new URL(`${path}?${FILES[path]}`, registration.scope).href

/** CDN GitHub Pages не смотрит на ?хеш и до 10 минут отдаёт старые файлы, поэтому содержимое сверяется с хешем */
async function download(cache, path) {
  const response = await fetch(key(path))
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer())
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  if (!hash.startsWith(FILES[path])) throw new Error(`${path}: не та версия файла`)
  await cache.put(key(path), response)
}

/** Ход скачивания показывает страница, см. src/update.tsx */
async function report(state) {
  for (const client of await clients.matchAll({ includeUncontrolled: true })) client.postMessage(state)
}

addEventListener('install', (event) => {
  skipWaiting()
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const have = new Set((await cache.keys()).map((r) => r.url))
      const missing = Object.keys(FILES).filter((path) => !have.has(key(path)))
      // Если что-то не скачалось, установка повторится при следующем заходе и продолжит с этого места
      let done = 0
      const total = missing.length
      const results = await Promise.allSettled(
        missing.map((path) => download(cache, path).then(() => report({ done: ++done, total }))),
      )
      const failed = results.find((r) => r.status === 'rejected')
      if (failed) {
        await report('failed')
        throw failed.reason
      }
    })(),
  )
})

addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const actual = new Set(Object.keys(FILES).map(key))
      await Promise.all((await cache.keys()).filter((r) => !actual.has(r.url)).map((r) => cache.delete(r)))
      await clients.claim()
    })(),
  )
})

addEventListener('fetch', (event) => {
  const [url] = event.request.url.split(/[?#]/)
  if (!url.startsWith(registration.scope)) return
  const path = url.slice(registration.scope.length) || 'index.html'
  if (path in FILES) event.respondWith(caches.open(CACHE).then((cache) => cache.match(key(path))))
})
