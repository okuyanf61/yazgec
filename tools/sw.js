// Service worker: uygulama bir kez açıldıktan sonra internet yokken de açılsın diye.
// Bu dosya derlemede doldurulur (tools/site-plugin.js): sürüm ve dosya listesi her yayında değişir.
//
// Kurallar:
// - Kurulum ya hep ya hiç: listedeki her dosya iner ve ana sayfa bu yayının kod dosyalarını
//   gösteriyorsa yeni sürüm devreye girer. Yayın kenar sunuculara yayılırken dosyalar karışık
//   gelirse kurulum başarısız olur, eski sürüm çalışmaya devam eder ve sonra yeniden denenir.
//   Böylece önbellekteki sayfa ile kod dosyaları hep aynı yayına aittir; boş sayfa oluşmaz.
// - Yeni sürüm beklemeden devralır; açık sayfa bunu görünce uygun anda kendini yeniler (src/lib/update.js).
// - /api/ istekleri ve bu listede olmayan her şey ağa gider, önbelleğe alınmaz. Paylaşım linkinin
//   (/oyun/…) yalnızca boş uygulama sayfası önbellekten gelir; skor her zaman /api/ üzerinden okunur.

const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const ENTRIES = __ENTRIES__

const CACHE = `yazgec-${VERSION}`
const SHELL = '/'

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      try {
        await Promise.all(
          PRECACHE.map(async (path) => {
            const res = await fetch(path, { cache: 'no-store' })
            if (!res.ok || res.redirected) throw new Error(`indirilemedi: ${path}`)
            if (path === SHELL) {
              const html = await res.clone().text()
              if (!ENTRIES.every((entry) => html.includes(entry))) throw new Error('karışık sürüm')
            }
            await cache.put(path, res)
          }),
        )
      } catch (error) {
        await caches.delete(CACHE)
        throw error
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        // Bu adreste yalnızca bu uygulama var: güncel olmayan her önbellek (eski adlılar dahil) silinir.
        names.filter((n) => n !== CACHE).map((n) => caches.delete(n)),
      )
      await self.clients.claim()
    })(),
  )
})

const isFile = (pathname) => /\.[a-z0-9]{1,12}$/i.test(pathname)

const fromCache = async (key, request) => {
  const cache = await caches.open(CACHE)
  return (await cache.match(key)) || fetch(request)
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    // Dosya adresleri (ör. /kurallar.md) olduğu gibi ağdan gelir; uygulama yolları ana sayfayı açar.
    if (isFile(url.pathname)) return
    event.respondWith(fromCache(SHELL, request))
    return
  }

  if (PRECACHE.includes(url.pathname)) event.respondWith(fromCache(url.pathname, request))
})
