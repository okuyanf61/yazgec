// Uygulamanın tamamını Cloudflare olmadan sunan ince katman.
// İstek önce statik dosyalara bakar (Cloudflare'deki gibi); dosya yoksa aynı Worker kodu
// (worker/index.js: API, link önizlemesi, eksik dosyaya 404, uygulama yollarına ana sayfa) çalışır.
// Veri, D1 yerine yerel bir SQLite dosyasında durur (server/d1.js).

import worker from '../worker/index.js'
import { createAssets } from './assets.js'

/**
 * İstemcinin adresi. Varsayılan: bağlantının kendi adresi (güvenli; dışarıdan gelen başlığa güvenilmez).
 * Sunucu bir ters vekilin arkasındaysa `trustProxyHeader` ile vekilin yazdığı başlık adı verilir
 * (ör. "x-forwarded-for" ya da "x-real-ip"); o zaman adres oradan okunur. x-forwarded-for'da
 * vekilin eklediği değer en sondakidir.
 */
export function clientIp(headers, remoteAddress, trustProxyHeader = '') {
  if (trustProxyHeader) {
    const raw = headers.get(trustProxyHeader.toLowerCase())
    const last = raw ? raw.split(',').pop().trim() : ''
    if (last) return last
  }
  return remoteAddress || 'yok'
}

export function createApp({ db, assetsDir, trustProxyHeader = '', siteUrl = '' }) {
  const assets = createAssets(assetsDir)
  const env = {
    DB: db,
    // Worker, uygulama yolları için ana sayfayı buradan ister.
    ASSETS: { fetch: async (request) => assets.respond(request) || new Response('Not found', { status: 404 }) },
  }
  const pending = new Set()
  const ctx = {
    waitUntil(promise) {
      const p = Promise.resolve(promise).catch(() => {})
      pending.add(p)
      p.finally(() => pending.delete(p))
    },
  }

  /** Web Request → Response. `remoteAddress` bağlantının adresidir. */
  async function handle(request, remoteAddress = '') {
    const url = new URL(request.url)
    if (url.pathname === '/healthz') {
      try {
        await db.prepare('SELECT 1 AS ok').first()
        return new Response('ok\n', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
      } catch {
        return new Response('veritabanı yok\n', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } })
      }
    }

    const asset = assets.respond(request)
    if (asset) return asset

    // API, istemci adresini Cloudflare'in başlığından okur. Dışarıdan gelen değer silinir ve
    // yerine bu sunucunun belirlediği adres yazılır; istemci onu taklit edemez.
    const headers = new Headers(request.headers)
    headers.set('cf-connecting-ip', clientIp(request.headers, remoteAddress, trustProxyHeader))
    const init = { method: request.method, headers }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body
      init.duplex = 'half'
    }
    return worker.fetch(new Request(request.url, init), env, ctx)
  }

  /** Node http isteğini karşılar. */
  async function listener(req, res) {
    try {
      // Adresin başı: SITE_URL verildiyse o (vekil arkasında doğru https adresi), yoksa Host başlığı.
      const origin = siteUrl || `http://${req.headers.host || 'localhost'}`
      const headers = new Headers()
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
      }
      const init = { method: req.method, headers }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        init.body = new ReadableStream({
          start(controller) {
            req.on('data', (chunk) => controller.enqueue(new Uint8Array(chunk)))
            req.on('end', () => controller.close())
            req.on('error', (e) => controller.error(e))
          },
          cancel() {
            req.destroy()
          },
        })
        init.duplex = 'half'
      }
      const response = await handle(new Request(new URL(req.url, origin), init), req.socket.remoteAddress)
      const out = {}
      response.headers.forEach((v, k) => (out[k] = v))
      res.writeHead(response.status, out)
      if (response.body && req.method !== 'HEAD') res.end(Buffer.from(await response.arrayBuffer()))
      else res.end()
    } catch (e) {
      console.error('sunucu', e && e.message)
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Sunucu hatası\n')
    }
  }

  return { handle, listener, idle: () => Promise.all([...pending]) }
}
