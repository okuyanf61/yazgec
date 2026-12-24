// Çevrimdışı çalışma ve sürüm geçişi (service worker: tools/sw.js).
//
// Yeni yayın gelince service worker arka planda kurulur ve devralır; açık sayfa bunu görünce
// kendini yeniler. El girişi, açık bir bölme ya da içine yazılan bir alan varsa yenileme o iş bitene kadar bekler:
// oyun localStorage'da durduğu için yenileme veri kaybettirmez, ama ekrandaki yarım giriş silinirdi.

const CHECK_EVERY_MS = 10 * 60 * 1000

const RECHECK_MS = 3000

let busy = 0
let pending = false
let timer = null

/**
 * Sayfa şu an yenilenirse kullanıcının işi bölünür mü: açık bir el girişi, açık bir bölme ya da
 * onay penceresi, ya da içine yazılan bir alan varsa evet.
 * `doc` testler için dışarıdan verilebilir.
 */
export function userIsBusy(doc = document, holds = busy) {
  if (holds > 0) return true
  if (doc.querySelector?.('.sheet, .overlay, .theme-options')) return true
  const el = doc.activeElement
  if (!el) return false
  const tag = (el.tagName || '').toUpperCase()
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true
}

function reloadWhenIdle() {
  if (!pending) return
  window.clearTimeout(timer)
  // Meşgulse beklenir ve ara ara yeniden bakılır; boşa çıkınca kısa bir aradan sonra yenilenir
  // (az önce kaydedilen el localStorage'a yazılmış olsun).
  timer = window.setTimeout(() => {
    if (userIsBusy()) reloadWhenIdle()
    else window.location.reload()
  }, userIsBusy() ? RECHECK_MS : 400)
}

/** Yenilemenin araya girmemesi gereken iş (el girişi) sürerken çağrılır; dönen fonksiyon işi bitirir. */
export function holdReload() {
  busy += 1
  let released = false
  return () => {
    if (released) return
    released = true
    busy -= 1
    reloadWhenIdle()
  }
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  // İlk kurulumda sayfa zaten günceldir; yalnızca bir sürümden ötekine geçişte yenilenir.
  let controlled = !!sw.controller
  sw.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true
      return
    }
    pending = true
    reloadWhenIdle()
  })

  window.addEventListener('load', async () => {
    try {
      const registration = await sw.register('/sw.js')
      let last = Date.now()
      const check = () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_EVERY_MS) return
        last = Date.now()
        registration.update().catch(() => {})
      }
      // Günlerce açık kalan sekme ya da ana ekran uygulaması da yeni yayını görsün.
      document.addEventListener('visibilitychange', check)
      window.addEventListener('online', check)
      window.setInterval(check, CHECK_EVERY_MS)
    } catch {
      // Kurulamadı (gizli pencere, eski tarayıcı): uygulama çevrimiçi olarak çalışmaya devam eder.
    }
  })
}
