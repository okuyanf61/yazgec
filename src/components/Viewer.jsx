import React, { useCallback, useEffect, useRef, useState } from 'react'
import Wordmark from './Wordmark'
import Board from './Board'
import ThemeToggle from './ThemeToggle'
import { createWatcher } from '../lib/live.js'
import { fetchWithTimeout } from '../lib/net.js'

const NOOP = () => {}

/** İzleyen sayfadaki "sen de skor tut" çağrısının adresi. */
export const CTA_HREF = '/?k=izle'

const BANNER = {
  live: ['Canlı', 'Salt okunur. Kendiliğinden güncellenir.'],
  finished: ['Sonuç', 'Oyun bitti. Salt okunur.'],
  offline: ['Bağlantı yok', 'Son bilinen skor gösteriliyor; bağlantı gelince güncellenecek. Salt okunur.'],
  paused: ['Durdu', 'Uzun süredir değişiklik yok; güncelleme durduruldu. Salt okunur.'],
}

const MESSAGE = {
  loading: ['Yükleniyor…', ''],
  missing: [
    'Oyun henüz burada değil',
    'Link doğruysa skoru tutan cihaz internete bağlanınca oyun kendiliğinden görünecek. Görünmüyorsa linki yeniden iste.',
  ],
  expired: [
    'Bu link kapandı',
    'Paylaşılan skorlar, son değişiklikten 30 gün sonra sunucudan silinir. Oyun, skoru tutan cihazın Geçmiş’inde duruyor; o cihazdan yeniden paylaşılırsa bu link yine açılır.',
  ],
  off: ['Paylaşım şu an kapalı', 'Sunucu hazır olunca bu link çalışacak.'],
  offline: ['Bağlanılamadı', 'İnternet bağlantını kontrol et; yeniden deneniyor.'],
}

/** "az önce", "40 sn önce", "3 dk önce": sunucuya en son ne zaman bakıldığı. */
export function sinceText(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000))
  if (sec < 10) return 'az önce'
  if (sec < 60) return `${Math.floor(sec / 5) * 5} sn önce`
  if (sec < 3600) return `${Math.floor(sec / 60)} dk önce`
  return `${Math.floor(sec / 3600)} sa önce`
}

/**
 * Son denetim zamanı: yoklamanın çalıştığını gösterir. Ekran açıkken birkaç saniyede bir tazelenir
 * ve bu sırada izleyiciyi "uyandırır": arka planda uyutulmuş bir zamanlayıcı varsa yoklama sürer.
 */
function Checked({ at, onTick }) {
  const [, setNow] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => {
      onTick()
      setNow((n) => n + 1)
    }, 5000)
    return () => window.clearInterval(t)
  }, [onTick])
  if (!at) return null
  return (
    <span className="muted checked-at" aria-live="off">
      Son denetim: {sinceText(Date.now() - at)}.
    </span>
  )
}

/** Paylaşım linkini açan ekran: salt okunur, oyun sürerken kendiliğinden güncellenir. */
function Viewer({ id }) {
  const [state, setState] = useState({ status: 'loading', session: null })
  const watcherRef = useRef(null)

  useEffect(() => {
    const watcher = createWatcher({
      id,
      fetchFn: (path, init) => fetchWithTimeout(path, init),
      onState: setState,
      // Görünürlüğe yoklama anında bakılır; "yeniden göründü" olayının gelmesine güvenilmez.
      isVisible: () => document.visibilityState !== 'hidden',
    })
    watcherRef.current = watcher
    // Bazı telefonlarda uygulama değiştirirken visibilitychange gelmeyebiliyor; pageshow ve focus da dinlenir.
    const wake = () => watcher.wake()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('pageshow', wake)
    window.addEventListener('focus', wake)
    window.addEventListener('online', wake)
    watcher.start()
    return () => {
      watcher.stop()
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('pageshow', wake)
      window.removeEventListener('focus', wake)
      window.removeEventListener('online', wake)
    }
  }, [id])

  const wakeWatcher = useCallback(() => watcherRef.current?.wake(), [])

  const { status, session } = state

  if (!session) {
    const [title, text] = MESSAGE[status] || MESSAGE.offline
    return (
      <main className="page">
        <header className="top">
          <Wordmark />
          <div className="top-actions">
            <a className="link-btn" href="/">
              Skor tut
            </a>
            <ThemeToggle />
          </div>
        </header>
        <div className="headline" role="status">
          <strong className="headline-name">{title}</strong>
          {text && <span className="note">{text}</span>}
        </div>
        {status === 'expired' && (
          <p>
            <a className="btn btn-primary banner-cta" href={CTA_HREF}>
              Sen de skor tut
            </a>
          </p>
        )}
        {status !== 'loading' && (
          <div className="secondary-actions">
            <button type="button" className="link-btn" onClick={() => watcherRef.current?.refresh()}>
              Yeniden dene
            </button>
          </div>
        )}
      </main>
    )
  }

  const [badge, text] = BANNER[status] || BANNER.offline
  const banner = (
    // Yalnızca durum (Canlı, Sonuç, Bağlantı yok) duyurulur; birkaç saniyede bir değişen
    // "Son denetim" yazısı duyuru alanının dışındadır, ekran okuyucuda sürekli okunmaz.
    <p className={`banner banner-${status}`}>
      <span role="status" style={{ display: 'contents' }}>
        <span className="badge">{badge}</span>
        <span>{text}</span>
      </span>
      {status === 'finished' && (
        // Sonuç sayfasını açan herkes kendi oyununu başlatabilsin. "k=izle" ziyaretin buradan
        // geldiğini gösterir (çerezsiz sayımda adres olarak görünür).
        <a className="btn btn-primary banner-cta" href={CTA_HREF}>
          Sen de skor tut
        </a>
      )}
      {status !== 'finished' && (
        <>
          <Checked at={state.checkedAt} onTick={wakeWatcher} />
          <button type="button" className="link-btn" onClick={() => watcherRef.current?.refresh()}>
            Yenile
          </button>
        </>
      )}
    </p>
  )

  return (
    <Board
      session={session}
      onChange={NOOP}
      onNewGame={NOOP}
      readOnly
      banner={banner}
      back={{ label: 'Skor tut', href: '/' }}
      share={{ url: window.location.origin + window.location.pathname, status: null, activate: NOOP }}
    />
  )
}

export default Viewer
