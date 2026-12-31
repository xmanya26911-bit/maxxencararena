// Service worker: caches the app shell, surface textures, audio and packed car
// models onto the user's device for offline play and fast subsequent loads.
const CACHE = 'maxxencararena-v3'
const CORE = ['./', './index.html', './manifest.webmanifest', './models/cars/catalog.json', './brand/maxxen-emblem.png', './brand/maxxen-wordmark.png', './brand/icon-192.png', './brand/icon-512.png']

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE).catch(() => {})).then(() => self.skipWaiting()))
})

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  // Cache-first for static assets & models so full load lives on device
  if (/\.(glb|gltf|webp|png|jpe?g|mp3|ogg|bin|car|wasm)$/i.test(url.pathname) || url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.open(CACHE).then(async cache => {
        const cached = await cache.match(req)
        if (cached) return cached
        const net = await fetch(req)
        if (net.ok) cache.put(req, net.clone()).catch(() => {})
        return net
      }).catch(() => fetch(req))
    )
    return
  }
  // Network-first with cache fallback for HTML/navigation
  e.respondWith(
    fetch(req).then(net => {
      if (net.ok) caches.open(CACHE).then(c => c.put(req, net.clone())).catch(() => {})
      return net
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  )
})
