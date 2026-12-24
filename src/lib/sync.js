// Önce cihaz: oyun her zaman önce localStorage'a yazılır, sunucuya sonra gönderilir.
//
// Her gönderim oturumun tamamını taşır (birkaç KB). Bu yüzden "bekleyen değişiklikler" bir kuyruk
// değil, tek bir sorudur: sunucunun onayladığı sürüm (sent) cihazdaki sürümden (rev) geride mi?
// Geri kaldıysa en güncel hali gönderilir; arada kaç değişiklik olduğu önemli değildir.
//
// Sunucuya ulaşılamazsa, limit dolarsa ya da API hata verirse oyun sürer; gönderim artan
// aralıklarla yeniden denenir. Bu dosya arayüzden ve tarayıcıdan bağımsızdır (fetch, depolama
// ve zamanlayıcı dışarıdan verilir), testleri test/sync.test.js içindedir.

import { loadShares, newShare, saveShares } from './share.js'
import { MAX_BODY_BYTES, wireBytes } from './wire.js'

/** Yeniden deneme aralıkları (ms): 5 sn'den 5 dk'ya. */
export const RETRY_STEPS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000]
const MAX_RETRY_AFTER = 3_600_000
const DEBOUNCE = 400

export function retryDelay(attempt, retryAfterSeconds = 0) {
  const step = RETRY_STEPS[Math.min(attempt, RETRY_STEPS.length - 1)]
  const asked = Number.isFinite(retryAfterSeconds) ? retryAfterSeconds * 1000 : 0
  return Math.max(step, Math.min(asked, MAX_RETRY_AFTER))
}

/**
 * Sunucu yanıtının anlamı:
 *   ok        kaydedildi
 *   retry     geçici sorun (ağ yok, limit, sunucu hatası): sonra yeniden dene
 *   off       paylaşım sunucuda kapalı (veritabanı bağlı değil): seyrek dene
 *   rejected  bu cihazın anahtarı kabul edilmedi: denemeyi bırak
 *   invalid   sunucu veriyi kabul etmedi: bir sonraki değişikliğe kadar bekle
 *   too_big   oyun sunucunun boyut sınırını aştı: bir sonraki değişikliğe kadar bekle
 */
export function classify(status, code) {
  if (status === 200 || status === 201) return 'ok'
  if (status === 401 || status === 403) return 'rejected'
  if (status === 413) return 'too_big'
  if (status === 400) return 'invalid'
  if (status === 503 && code === 'kapali') return 'off'
  return 'retry'
}

/** Bir oturumu bir kez göndermeyi dener. Dönen: { outcome, retryAfter } */
export async function pushOnce(fetchFn, share, rev, session) {
  let res
  try {
    res = await fetchFn(`/api/oyun/${share.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${share.key}` },
      body: JSON.stringify({ rev, session }),
    })
  } catch {
    return { outcome: 'retry', retryAfter: 0 }
  }
  let body = null
  try {
    body = await res.json()
  } catch {
    // gövde JSON değil (ör. Cloudflare'in hata sayfası)
  }
  return {
    outcome: classify(res.status, body?.error ?? null),
    retryAfter: Number(res.headers?.get?.('retry-after')) || 0,
    // Sunucunun elindeki sürüm. Gönderilenden büyükse sunucu bu gönderimi yazmamıştır.
    serverRev: Number.isInteger(body?.rev) ? body.rev : null,
  }
}

/**
 * Eşitleyici. Durumlar (statusOf):
 *   null        bu oturum paylaşılmıyor
 *   'synced'    sunucu güncel
 *   'sending'   gönderiliyor
 *   'waiting'   gönderilemedi, yeniden denenecek
 *   'off'       paylaşım sunucuda kapalı
 *   'rejected'  anahtar kabul edilmedi
 *   'invalid'   sunucu veriyi kabul etmedi
 *   'too_big'   oyun paylaşım için fazla büyüdü (cihazda sürer)
 */
// Yalnızca o sürüm için geçerli kalıcı sorunlar: yeni değişiklik yeniden denetir.
const PER_REV = new Set(['invalid', 'too_big'])

export function createSyncer({
  storage,
  fetchFn,
  getSession,
  onChange = () => {},
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
  now = () => Date.now(),
}) {
  let shares = loadShares(storage)
  const problems = {} // sessionId → { state, rev }
  let sending = null
  let running = false
  let again = false
  let attempt = 0
  let timer = null
  // Sunucu "paylaşım kapalı" ya da "limit doldu, şu kadar bekle" dediyse o ana kadar hiç istek
  // atılmaz: yeni değişiklikler cihazda birikir, süre dolunca son hal tek istekte gider.
  let holdUntil = 0

  const persist = () => saveShares(storage, shares)
  const isPending = (sid) => shares[sid] && shares[sid].sent < shares[sid].rev
  // Kalıcı bir sorun yalnızca o sürüm için geçerlidir; yeni değişiklik yeniden denetir.
  const isBlocked = (sid) => {
    const p = problems[sid]
    return !!p && (p.state === 'rejected' || (PER_REV.has(p.state) && p.rev === shares[sid]?.rev))
  }

  function schedule(ms) {
    if (timer !== null) clearTimer(timer)
    timer = setTimer(() => {
      timer = null
      holdUntil = 0
      run()
    }, ms)
  }

  async function run() {
    if (running) {
      again = true
      return
    }
    if (now() < holdUntil) return // bekleme süresi dolunca zamanlayıcı yeniden dener
    running = true
    if (timer !== null) {
      clearTimer(timer)
      timer = null
    }
    let delay = null
    try {
      do {
        again = false
        for (const sid of Object.keys(shares)) {
          if (!isPending(sid) || isBlocked(sid)) continue
          const session = getSession(sid)
          if (!session) continue
          const share = shares[sid]
          const rev = share.rev
          // Sınırı aşan oyun hiç gönderilmez: sunucu zaten reddederdi.
          if (wireBytes(rev, session) > MAX_BODY_BYTES) {
            problems[sid] = { state: 'too_big', rev }
            continue
          }
          sending = sid
          onChange()
          const { outcome, retryAfter, serverRev } = await pushOnce(fetchFn, share, rev, session)
          sending = null
          if (!shares[sid]) continue // gönderim sırasında silindi
          if (outcome === 'ok' && serverRev !== null && serverRev > rev) {
            // Cihazdaki sürüm sunucunun gerisinde (ör. paylaşım kaydı depolamaya yazılamadan sayfa
            // yenilendi): sunucu gönderimi yazmadan "tamam" dedi. Sürüm sunucununkini geçecek
            // şekilde ilerletilir ve oturum yeniden gönderilir; yoksa izleyenler eski skoru görürdü.
            shares = { ...shares, [sid]: { ...shares[sid], rev: Math.max(shares[sid].rev, serverRev + 1) } }
            persist()
            again = true
          } else if (outcome === 'ok') {
            shares = { ...shares, [sid]: { ...shares[sid], sent: Math.max(shares[sid].sent, rev) } }
            persist()
            delete problems[sid]
            attempt = 0
            if (isPending(sid)) again = true // gönderim sırasında yeni değişiklik geldi
          } else if (outcome === 'rejected' || PER_REV.has(outcome)) {
            problems[sid] = { state: outcome, rev }
          } else {
            problems[sid] = { state: outcome === 'off' ? 'off' : 'waiting', rev }
            delay = retryDelay(attempt, retryAfter)
            if (outcome === 'off' || retryAfter > 0) holdUntil = now() + delay
            attempt += 1
            break // sunucuya ulaşılamıyor: öbür oturumları da şimdi deneme
          }
        }
      } while (again && delay === null)
    } finally {
      sending = null
      running = false
    }
    if (delay !== null) schedule(delay)
    onChange()
  }

  return {
    shareOf: (sid) => shares[sid] || null,

    /**
     * Oturumu paylaşıma açar (zaten açıksa aynı linki döndürür) ve göndermeye başlar.
     * Süren oyun için uygulama bunu kendiliğinden çağırır; link oyun başlar başlamaz hazırdır.
     */
    activate(sid) {
      if (!shares[sid]) {
        shares = { ...shares, [sid]: newShare() }
        persist()
        run()
      } else if (isPending(sid)) run()
      else this.verify(sid)
      return shares[sid]
    },

    /**
     * Link hâlâ açık mı diye sunucuya sorar (paylaşım bölmesi açılınca). Sunucu oyunu saklama
     * süresi dolduğu için silmişse (410) ya da hiç bilmiyorsa (404), cihazdaki oyun aynı link ve
     * anahtarla yeniden gönderilir. Gönderilecek değişiklik varken sormaya gerek yoktur.
     */
    async verify(sid) {
      const share = shares[sid]
      if (!share || isPending(sid) || isBlocked(sid) || running || now() < holdUntil) return
      let res
      try {
        res = await fetchFn(`/api/oyun/${share.id}?rev=${share.sent}`, { cache: 'no-store' })
      } catch {
        return
      }
      if (res.status !== 410 && res.status !== 404) return
      if (!shares[sid] || isPending(sid)) return
      shares = { ...shares, [sid]: { ...shares[sid], rev: shares[sid].rev + 1 } }
      persist()
      onChange()
      await run()
    },

    /** Oturum değişti: sürümü artır ve kısa bir beklemeden sonra gönder. */
    touch(sid) {
      if (!shares[sid]) return
      shares = { ...shares, [sid]: { ...shares[sid], rev: shares[sid].rev + 1 } }
      persist()
      if (now() < holdUntil) return onChange()
      attempt = 0
      if (!running) schedule(DEBOUNCE)
      else again = true
      onChange()
    },

    /** Bekleyen ne varsa şimdi göndermeyi dener (sayfa açılışı, bağlantı gelince, sekme öne gelince). */
    flush() {
      if (now() < holdUntil) return
      if (Object.keys(shares).some((sid) => isPending(sid) && !isBlocked(sid))) {
        attempt = 0
        run()
      }
    },

    /**
     * Başka bir sekme paylaşım kayıtlarını değiştirdi: depolamadaki hal alınır. Aynı oyun için iki
     * tarafta da kayıt varsa sürümlerin büyüğü geçerlidir; böylece bu sekme, öbür sekmenin
     * gönderdiği sürümün gerisinde kalmaz.
     */
    adopt() {
      const stored = loadShares(storage)
      const merged = {}
      for (const [sid, theirs] of Object.entries(stored)) {
        const mine = shares[sid]
        merged[sid] =
          mine && mine.id === theirs.id
            ? { ...theirs, rev: Math.max(mine.rev, theirs.rev), sent: Math.max(mine.sent, theirs.sent) }
            : theirs
      }
      for (const sid of Object.keys(problems)) if (!merged[sid]) delete problems[sid]
      shares = merged
      onChange()
    },

    forget(sid) {
      if (!shares[sid]) return
      const { [sid]: _removed, ...rest } = shares
      shares = rest
      delete problems[sid]
      persist()
      onChange()
    },

    statusOf(sid) {
      if (!shares[sid]) return null
      if (!isPending(sid)) return 'synced'
      if (sending === sid) return 'sending'
      const p = problems[sid]
      // Eski bir sürümün reddi yeni değişiklik için geçerli değildir.
      if (!p || (PER_REV.has(p.state) && p.rev !== shares[sid].rev)) return 'sending'
      return p.state
    },

    stop() {
      if (timer !== null) clearTimer(timer)
      timer = null
    },
  }
}
