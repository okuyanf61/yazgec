// Güvenlik başlıkları. Aynı değerler üç yerde kullanılır: derlemede üretilen `_headers` dosyası
// (statik dosyalar; bkz. tools/site-plugin.js), Worker'ın kendi ürettiği sayfalar (worker/index.js)
// ve API yanıtları (worker/api.js).
//
// İçerik güvenliği politikası (CSP): sayfa yalnızca kendi adresinden gelen betiği ve ana sayfadaki
// tek satır içi betiği (özetiyle) çalıştırır. Yazma anahtarları tarayıcıda durduğu için, bir gün
// sayfaya yabancı bir betik sızsa bile çalışamaması gerekir. Sayfa başka sitelerin çerçevesine de girmez.

/** Her yanıtta geçerli başlıklar. */
export const BASE_SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
}

/** API yanıtları belge değildir: hiçbir şey yükleyemez, çerçevelenemez. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'"

// Cloudflare Web Analytics (çerezsiz ziyaret sayımı) açılırsa betiği ve ölçüm adresi.
const ANALYTICS_SCRIPT = 'https://static.cloudflareinsights.com'
const ANALYTICS_CONNECT = 'https://cloudflareinsights.com'

/** HTML içindeki satır içi çalıştırılabilir betiklerin metinleri (src'li ve veri türündekiler hariç). */
export function inlineScripts(html) {
  const out = []
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1]
    if (/\bsrc\s*=/i.test(attrs)) continue
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase()
    if (type && type !== 'module' && type !== 'text/javascript') continue
    out.push(m[2])
  }
  return out
}

async function sha256Base64(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  let bin = ''
  for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b)
  return btoa(bin)
}

export function contentSecurityPolicy(scriptHashes = []) {
  const scripts = ["'self'", ...scriptHashes.map((h) => `'sha256-${h}'`), ANALYTICS_SCRIPT]
  return [
    "default-src 'self'",
    `script-src ${scripts.join(' ')}`,
    // Stil: kendi dosyası ve bileşenlerin satır içi stilleri.
    "style-src 'self' 'unsafe-inline'",
    // Sonuç resminin önizlemesi data: adresiyle gösterilir.
    "img-src 'self' data: blob:",
    `connect-src 'self' ${ANALYTICS_CONNECT}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

// Aynı sayfa için özet bir kez hesaplanır.
let cached = { html: null, csp: null }

/** Bir HTML sayfasının güvenlik başlıkları (içindeki satır içi betiklerin özetleriyle). */
export async function pageSecurityHeaders(html) {
  if (cached.html !== html) {
    const hashes = await Promise.all(inlineScripts(html).map(sha256Base64))
    cached = { html, csp: contentSecurityPolicy([...new Set(hashes)]) }
  }
  return { ...BASE_SECURITY_HEADERS, 'content-security-policy': cached.csp }
}
