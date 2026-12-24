// Statik dosyalar: Cloudflare'in statik dosya sunumuyla aynı davranır.
//   /            → index.html
//   /kurallar    → kurallar.html (uzantısız adres)
//   /x.html      → uzantısız adrese yönlendirme
//   Derlemede üretilen _headers kuralları (güvenlik başlıkları, /assets/* için uzun önbellek) burada da geçerlidir.
// Dosya yoksa null döner; o zaman istek Worker koduna (worker/index.js) düşer.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/vnd.microsoft.icon',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

const DEFAULT_CACHE = 'public, max-age=0, must-revalidate'

/** _headers dosyasını okur: [{ pattern, headers: [[ad, değer]] }]. */
export function parseHeaders(text) {
  const rules = []
  let current = null
  for (const raw of text.split('\n')) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue
    if (!/^\s/.test(raw)) {
      current = { pattern: raw.trim(), headers: [] }
      rules.push(current)
    } else if (current) {
      const i = raw.indexOf(':')
      if (i > 0) current.headers.push([raw.slice(0, i).trim().toLowerCase(), raw.slice(i + 1).trim()])
    }
  }
  return rules
}

const matches = (pattern, pathname) =>
  pattern.endsWith('*') ? pathname.startsWith(pattern.slice(0, -1)) : pattern === pathname

export function createAssets(dir) {
  const headersFile = join(dir, '_headers')
  const rules = existsSync(headersFile) ? parseHeaders(readFileSync(headersFile, 'utf8')) : []

  const fileAt = (rel) => {
    // Klasörün dışına çıkan yollar (..) hiçbir zaman okunmaz.
    const full = normalize(join(dir, rel))
    if (full !== dir && !full.startsWith(dir + sep)) return null
    try {
      return statSync(full).isFile() ? full : null
    } catch {
      return null
    }
  }

  /** İstenen yol için dosya; yoksa null. Dönen: { file } ya da { redirect }. */
  function resolve(pathname) {
    let path
    try {
      // Art arda eğik çizgiler teke iner: "//_headers" kural dosyasını okutmasın, "//x.html"
      // yönlendirmesi de tarayıcıda başka bir siteye ("//x") gitmesin.
      path = decodeURIComponent(pathname).replace(/\/{2,}/g, '/')
    } catch {
      return null
    }
    if (path.includes('\0') || path === '/_headers') return null
    if (path === '/index.html') return { redirect: '/' }
    if (path.endsWith('.html')) {
      return fileAt(path) ? { redirect: path.slice(0, -5) } : null
    }
    if (path.endsWith('/')) {
      const index = fileAt(`${path}index.html`)
      return index ? { file: index } : null
    }
    const exact = fileAt(path)
    if (exact) return { file: exact }
    const html = fileAt(`${path}.html`)
    return html ? { file: html } : null
  }

  /** Statik dosya cevabı (Response) ya da dosya yoksa null. */
  function respond(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return null
    const url = new URL(request.url)
    const found = resolve(url.pathname)
    if (!found) return null
    if (found.redirect) {
      return new Response(null, { status: 307, headers: { location: found.redirect + url.search } })
    }
    const body = readFileSync(found.file)
    const etag = `"${createHash('sha1').update(body).digest('hex').slice(0, 20)}"`
    const headers = new Headers({
      'content-type': TYPES[extname(found.file).toLowerCase()] || 'application/octet-stream',
      'cache-control': DEFAULT_CACHE,
      etag,
      'x-content-type-options': 'nosniff',
    })
    for (const rule of rules) {
      if (matches(rule.pattern, url.pathname)) for (const [k, v] of rule.headers) headers.set(k, v)
    }
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers })
  }

  return { respond, resolve }
}
