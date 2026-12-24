// Yalnızca statik dosyalar arasında BULUNAMAYAN isteklerde çalışır.
// Var olan dosyalar (index.html, /assets/…, /kurallar, ikonlar) Worker kodu çalışmadan, ücretsiz sunulur.
//
// - Eksik bir dosya (ör. eski bir yayından kalan /assets/index-ESKI.js) gerçek 404 alır.
//   Böylece tarayıcı HTML'i kod diye çalıştırmaya uğraşmaz ve index.html'deki
//   kendini toparlama kodu devreye girer.
// - /api/ altı paylaşım API'sidir (bkz. worker/api.js).
// - Paylaşım linki (/oyun/<kimlik>) ana sayfayı o oyunun önizleme etiketleriyle döndürür
//   (bkz. worker/preview.js); öbür uygulama yolları (ör. /gecmis) ana sayfayı olduğu gibi açar.
// - Olmayan bir kural sayfası (/kurallar/<bir şey>) ana sayfayı 404 durumuyla döndürür.

import { handleApi } from './api.js'
import { cleanup } from './cleanup.js'
import { applyPreview, gamePreview, GENERIC_PREVIEW } from './preview.js'
import { BASE_SECURITY_HEADERS, pageSecurityHeaders } from './security.js'
import { shareIdFromPath } from '../src/lib/share.js'

const isFileRequest = (pathname) =>
  pathname.startsWith('/assets/') || /\.[a-z0-9]{1,12}$/i.test(pathname)

/** Paylaşım linkinin sayfası: tek satır okuma, sonra birkaç metin değişikliği. */
async function gamePage(request, env, url, id) {
  const page = await env.ASSETS.fetch(new Request(new URL('/', url), request))
  if (!page.ok) return page

  let preview = null
  if (id && env.DB) {
    try {
      const row = await env.DB.prepare('SELECT data FROM games WHERE id = ?').bind(id).first()
      if (row) preview = gamePreview(row.data)
    } catch (e) {
      // Veritabanına ulaşılamadı: sayfa genel önizlemeyle açılır.
      console.error('onizleme', e && e.message)
    }
  }

  const html = applyPreview(await page.text(), {
    ...(preview || GENERIC_PREVIEW),
    url: `${url.origin}${url.pathname}`,
  })
  return new Response(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
      'x-robots-tag': 'noindex',
      ...(html ? await pageSecurityHeaders(html) : BASE_SECURITY_HEADERS),
    },
  })
}

/**
 * Ana sayfayı bir uygulama yolu için döndürür. Güvenlik başlıkları burada da eklenir: statik
 * dosyaların başlık kuralları (`_headers`) Worker'ın döndürdüğü yanıtlara uygulanmayabilir.
 */
async function appPage(request, page, { status = page.status, extra = {} } = {}) {
  const headers = new Headers(page.headers)
  for (const [k, v] of Object.entries(extra)) headers.set(k, v)
  const isHtml = (headers.get('content-type') || '').startsWith('text/html')
  if (page.status !== 200 || !isHtml || request.method === 'HEAD') {
    for (const [k, v] of Object.entries(BASE_SECURITY_HEADERS)) headers.set(k, v)
    return new Response(request.method === 'HEAD' ? null : page.body, { status, headers })
  }
  const html = await page.text()
  for (const [k, v] of Object.entries(await pageSecurityHeaders(html))) headers.set(k, v)
  // Gövde yeniden yazıldığı için uzunluk ve sıkıştırma başlıkları asıl yanıttan taşınmaz.
  headers.delete('content-length')
  headers.delete('content-encoding')
  return new Response(html, { status, headers })
}

export default {
  /** Günlük temizlik (bkz. worker/cleanup.js). Veritabanı bağlı değilse yapacak iş yoktur. */
  async scheduled(_event, env, ctx) {
    if (!env.DB) return
    const work = cleanup(env.DB).catch((e) => console.error('temizlik', e && e.message))
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work)
    return work
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/api/')) return handleApi(request, env, { ctx })

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } })
    }

    if (isFileRequest(url.pathname)) {
      return new Response('Not found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...BASE_SECURITY_HEADERS },
      })
    }

    if (url.pathname.startsWith('/oyun/')) return gamePage(request, env, url, shareIdFromPath(url.pathname))

    const page = await env.ASSETS.fetch(new Request(new URL('/', url), request))

    // Kural sayfaları statik dosyadır; buraya düşen /kurallar/<bir şey> yoktur. Uygulama yine
    // açılır ama arama motoru sayfayı var saymasın diye 404 ve noindex ile döner.
    if (url.pathname.startsWith('/kurallar/') && page.ok) {
      return appPage(request, page, { status: 404, extra: { 'x-robots-tag': 'noindex', 'cache-control': 'no-cache' } })
    }

    // Uygulama yolu: ana sayfayı döndür (adres çubuğundaki yol değişmez).
    return appPage(request, page)
  },
}
