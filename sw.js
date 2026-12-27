// Офлайн-режим: весь сайт лежит в кэше. FILES (путь → хеш содержимого) подставляет сборка, см. vite.config.js.
// Хеш в ключе кэша, поэтому после обновления скачиваются только изменившиеся файлы.
const FILES = __FILES__
const CACHE = 'easy-dgt'
const key = (path) => new URL(`${path}?${FILES[path]}`, registration.scope).href

addEventListener('install', (event) => {
  skipWaiting()
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const have = new Set((await cache.keys()).map((r) => r.url))
      await cache.addAll(Object.keys(FILES).map(key).filter((url) => !have.has(url)))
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
