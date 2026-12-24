// Küçük yönlendirme: adres çubuğundaki yol. Uygulama yolları: /, /gecmis, /gecmis/<oturum>, /oyun/<kimlik>.
import { useEffect, useState } from 'react'

export function navigate(path, { replace = false } = {}) {
  if (path === window.location.pathname) return
  if (replace) window.history.replaceState(null, '', path)
  else window.history.pushState(null, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

export function usePath() {
  const [path, setPath] = useState(() => window.location.pathname)
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  return path
}

/**
 * Üretilmiş HTML içindeki uygulama bağlantıları (ör. /kurallar/…) sayfayı yeniden yüklemeden açılır.
 * Dosya adresleri, başka siteler, sayfa içi (#) bağlantılar ve yeni sekme tıklamaları tarayıcıya kalır.
 */
export function followAppLink(event) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const a = event.target.closest?.('a[href]')
  const href = a?.getAttribute('href') || ''
  if (!href.startsWith('/') || href.startsWith('//') || /\.[a-z0-9]{1,12}$/i.test(href.split('#')[0])) return
  const url = new URL(href, window.location.origin)
  event.preventDefault()
  if (url.pathname === window.location.pathname) {
    document.getElementById(url.hash.slice(1))?.scrollIntoView()
    return
  }
  window.history.pushState(null, '', url.pathname + url.hash)
  window.dispatchEvent(new PopStateEvent('popstate'))
  if (url.hash) requestAnimationFrame(() => document.getElementById(url.hash.slice(1))?.scrollIntoView())
  else window.scrollTo(0, 0)
}

/** Adresteki bölüm adı (#ceza → "ceza"). Bozuk kodlanmış adres ("#%") boş sayılır. */
export function hashTarget(hash) {
  try {
    return decodeURIComponent(hash.slice(1))
  } catch {
    return ''
  }
}
