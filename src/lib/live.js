// İzleyen ekranın sunucuyu yoklaması. İstek bütçesini korumak için:
//   - yalnızca sekme görünürken sorar,
//   - bildiği sürüm numarasını gönderir; değişiklik yoksa sunucu gövdesiz kısa bir yanıt döner,
//   - uzun süre değişiklik olmazsa seyrekleşir, çok uzun sürerse durur,
//   - biten oyunu sormayı bırakır (sekme yeniden öne gelince bir kez bakar).
//
// Sağlamlık: zamanlayıcı sekme gizliyken de kurulu kalır ve görünürlüğe yoklama anında bakılır;
// yoklamanın sürmesi "sekme yeniden göründü" olayının gelmesine bağlı değildir (bu olay bazı
// telefonlarda uygulama değiştirirken gelmeyebiliyor). `wake()` her fırsatta çağrılabilir:
// gecikmiş ya da kaybolmuş bir yoklamayı hemen yapar, gereksiz istek atmaz.
// Sürüm adresle gönderilir (?rev=N) ve tarayıcının önbelleği devre dışı bırakılır; böylece
// sonuç, tarayıcının koşullu istekleri nasıl ele aldığına bağlı kalmaz.
// Tarayıcıdan bağımsızdır; testleri test/live.test.js içindedir.

import { tryCleanSession } from './wire.js'

export const POLL = {
  /** Oyun sürerken yoklama aralığı. */
  live: 15_000,
  /** quietAfter süresince değişiklik olmadıysa aralık. */
  quiet: 60_000,
  quietAfter: 10 * 60_000,
  /** Bu kadar süre değişiklik olmadıysa yoklama durur (sekme yeniden öne gelince sürer). */
  stopAfter: 3 * 3_600_000,
  /** Oyun sunucuda henüz yokken aralık ve en fazla deneme. */
  missing: 20_000,
  missingTries: 30,
  /** Hata sonrası aralıklar. */
  errors: [15_000, 30_000, 60_000, 120_000],
  off: 300_000,
  /** Art arda gelen "uyan" çağrılarında (odak, görünürlük, sayfa gösterimi) iki istek arası en az süre. */
  minGap: 2_000,
}

/**
 * Durumlar: 'loading' | 'live' | 'finished' | 'missing' | 'expired' | 'offline' | 'off' | 'paused'
 * onState({ status, session, rev, updatedAt, checkedAt }) her değişiklikte çağrılır.
 * checkedAt: sunucudan en son yanıt alınan an (değişiklik olsun olmasın).
 * `isVisible`: sekme şu an görünüyor mu; yoklama anında sorulur.
 */
export function createWatcher({
  id,
  fetchFn,
  onState,
  isVisible = () => true,
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
}) {
  let state = { status: 'loading', session: null, rev: null, updatedAt: null, checkedAt: null }
  let stopped = false
  let busy = false
  let timer = null
  let dueAt = null // kurulu yoklamanın zamanı; zamanlayıcı kaybolduysa bununla anlaşılır
  let wasHidden = false
  let lastFetchAt = -Infinity
  let lastChange = now()
  let errorCount = 0
  let missingCount = 0

  const set = (patch) => {
    state = { ...state, ...patch }
    onState(state)
  }

  const cancel = () => {
    if (timer !== null) clearTimer(timer)
    timer = null
    dueAt = null
  }

  function plan(ms) {
    cancel()
    if (stopped || ms === null) return
    dueAt = now() + ms
    timer = setTimer(() => {
      timer = null
      dueAt = null
      tick()
    }, ms)
  }

  /** Bir sonraki yoklamaya kadar beklenecek süre; null ise yoklama durur. */
  function nextDelay() {
    if (state.status === 'finished' || state.status === 'paused' || state.status === 'expired') return null
    if (state.status === 'off') return POLL.off
    if (state.status === 'missing') return missingCount >= POLL.missingTries ? null : POLL.missing
    if (state.status === 'offline') return POLL.errors[Math.min(errorCount - 1, POLL.errors.length - 1)]
    const idle = now() - lastChange
    if (idle >= POLL.stopAfter) {
      set({ status: 'paused' })
      return null
    }
    return idle >= POLL.quietAfter ? POLL.quiet : POLL.live
  }

  /** `force`: görünürlüğe bakmadan sor (ilk yükleme ve elle yenileme). */
  async function tick(force = false) {
    if (busy || stopped) return
    if (!force && !isVisible()) {
      // Gizli sekme istek atmaz; zamanlayıcı kurulu kalır ki görünür olunca yoklama sürsün.
      wasHidden = true
      plan(nextDelay())
      return
    }
    busy = true
    cancel()
    lastFetchAt = now()
    try {
      const query = state.rev !== null ? `?rev=${state.rev}` : ''
      const res = await fetchFn(`/api/oyun/${id}${query}`, { cache: 'no-store' })
      if (res.status === 204 || res.status === 304) {
        errorCount = 0
        const patch = { checkedAt: now() }
        if (state.status === 'offline' || state.status === 'paused') {
          patch.status = state.session.finished ? 'finished' : 'live'
        }
        set(patch)
      } else if (res.status === 200) {
        const body = await res.json()
        const session = tryCleanSession(body.session)
        if (!session) throw new Error('gecersiz')
        errorCount = 0
        missingCount = 0
        // Sürüm değişmediyse (ör. sunucu kısa yanıt yerine tam yanıt döndüyse) "değişiklik" sayılmaz.
        if (body.rev !== state.rev) lastChange = now()
        set({
          status: session.finished ? 'finished' : 'live',
          session,
          rev: body.rev,
          updatedAt: body.updatedAt,
          checkedAt: now(),
        })
      } else if (res.status === 410) {
        // Saklama süresi doldu: sunucuda skor yok. Yoklama durur; elle yenileyince yeniden bakılır
        // (oyunun sahibi yeniden paylaşırsa link yine açılır).
        errorCount = 0
        set({ status: 'expired', session: null, rev: null, updatedAt: null, checkedAt: now() })
      } else if (res.status === 404) {
        missingCount += 1
        // Daha önce görülen oyun kaybolduysa son bilinen hal ekranda kalır.
        set({ status: state.session ? 'offline' : 'missing' })
        if (state.session) errorCount += 1
      } else {
        let code = null
        try {
          code = (await res.json())?.error ?? null
        } catch {
          // gövde JSON değil
        }
        if (res.status === 503 && code === 'kapali' && !state.session) set({ status: 'off' })
        else throw new Error(`http ${res.status}`)
      }
    } catch {
      errorCount += 1
      set({ status: state.session ? 'offline' : state.status === 'off' ? 'off' : 'offline' })
    } finally {
      busy = false
    }
    plan(nextDelay())
  }

  const resume = () => {
    lastChange = now()
    missingCount = 0
    if (state.status === 'paused') set({ status: 'live' })
  }

  return {
    start() {
      onState(state)
      tick(true)
    },
    /**
     * "Uyan": sekme göründüğünde, odak geldiğinde, sayfa yeniden gösterildiğinde, bağlantı
     * geldiğinde ve ekran açıkken ara ara çağrılır. Şu durumlarda hemen sorar:
     *   - sekme gizliydi ve yeniden göründü (biten oyun için de bir kez),
     *   - kurulu yoklamanın zamanı geçmiş (zamanlayıcı arka planda uyutulmuş),
     *   - yoklama sürmesi gerekirken kurulu zamanlayıcı yok.
     * Başka durumda hiçbir şey yapmaz; art arda çağrılması istek sayısını artırmaz.
     */
    wake() {
      if (stopped || busy) return
      if (!isVisible()) {
        wasHidden = true
        return
      }
      const overdue = dueAt !== null && now() >= dueAt
      const lost = timer === null && nextDelayIfRunning() !== null
      if (!wasHidden && !overdue && !lost) return
      if (now() - lastFetchAt < POLL.minGap) return
      if (wasHidden) resume()
      wasHidden = false
      tick()
    },
    /** Elle yenileme: hemen sorar. */
    refresh() {
      resume()
      wasHidden = false
      tick(true)
    },
    stop() {
      stopped = true
      cancel()
    },
    get state() {
      return state
    },
  }

  /** Yoklama sürmeli mi: durmuş durumlar dışında bir aralık döner (durumu değiştirmeden). */
  function nextDelayIfRunning() {
    if (['finished', 'paused', 'loading', 'expired'].includes(state.status)) return null
    if (state.status === 'missing' && missingCount >= POLL.missingTries) return null
    return POLL.live
  }
}
