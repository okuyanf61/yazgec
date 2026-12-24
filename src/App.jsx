import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import Setup from './components/Setup'
import Board from './components/Board'
import History from './components/History'
import Viewer from './components/Viewer'
import Rules from './components/Rules'
import Question from './components/Question'
import { questionFromPath } from './lib/questions.js'
import ConfirmDialog from './components/ConfirmDialog'
import { createSession, loadSession, saveSession, savePrefs, SESSION_KEY } from './lib/session.js'
import { HISTORY_KEY, loadHistory, removeFromHistory, saveHistory, upsertHistory } from './lib/history.js'
import { createSyncer } from './lib/sync.js'
import { SHARES_KEY, shareIdFromPath, shareUrl } from './lib/share.js'
import { nearWireLimit } from './lib/wire.js'
import { navigate, usePath } from './lib/router.js'
import { fetchWithTimeout } from './lib/net.js'
import { RULES_PATH } from './lib/rules.js'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Geçmişten bir oyun yeniden açılırken, o an açık olan oyuna ne olacağını söyler. */
function reopenNote(current) {
  const rest = 'Kaldığı yerden devam eder: el girebilir, düzeltebilir, parti ekleyebilirsin. Paylaşım linki aynı kalır.'
  if (!current) return rest
  const hasHands = current.partis.some((p) => p.hands.length > 0)
  return hasHands
    ? `Şu an açık olan oyun kapanır ve Geçmiş’te durur; oradan yine açabilirsin. ${rest}`
    : `Şu an açık olan oyunda henüz el yok; o oyun kapanır. ${rest}`
}

/** Skoru tutan cihaz: oyun, geçmiş ve paylaşım kayıtları bu cihazın localStorage'ında durur. */
function Device({ path }) {
  const storage = window.localStorage
  const [session, setSession] = useState(() => loadSession(storage))
  const [history, setHistory] = useState(() => loadHistory(storage))
  const [, refresh] = useReducer((n) => n + 1, 0)
  const [reopen, setReopen] = useState(null) // yeniden açılması istenen geçmiş oyun

  const latest = useRef({ session, history })
  latest.current = { session, history }

  const syncer = useMemo(
    () =>
      createSyncer({
        storage,
        fetchFn: (url, init) => fetchWithTimeout(url, init),
        getSession: (sid) => {
          const { session: s, history: h } = latest.current
          return s?.id === sid ? s : h.find((x) => x.session.id === sid)?.session || null
        },
        onChange: refresh,
      }),
    [storage],
  )

  // Aynı cihazda ikinci bir sekme (ya da ana ekran uygulaması) kaydı değiştirdiyse bu sekme onu
  // alır; yoksa eski haliyle üzerine yazar ve öbür sekmede girilen eller kaybolurdu.
  const adopted = useRef(null)
  useEffect(() => {
    const onStorage = (event) => {
      if (event.storageArea !== storage) return
      if (event.key === SESSION_KEY || event.key === null) {
        const next = loadSession(storage)
        if (!same(next, latest.current.session)) {
          adopted.current = next
          setSession(next)
        }
      }
      if (event.key === HISTORY_KEY || event.key === null) {
        const next = loadHistory(storage)
        if (!same(next, latest.current.history)) setHistory(next)
      }
      if (event.key === SHARES_KEY || event.key === null) syncer.adopt()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [storage, syncer])

  // Önce cihaz: her değişiklik önce buraya yazılır, sunucuya sonra gönderilir.
  const previous = useRef(session)
  useEffect(() => {
    // Öbür sekmeden alınan hal zaten depolamadadır ve o sekme gönderir: yeniden yazılmaz, gönderilmez.
    const fromOtherTab = adopted.current === session
    adopted.current = null
    if (fromOtherTab) {
      previous.current = session
      return
    }
    saveSession(storage, session)
    if (session) {
      setHistory((h) => {
        const old = h.find((x) => x.session.id === session.id)
        return old && same(old.session, session) ? h : upsertHistory(h, session)
      })
      // Her oyun başlar başlamaz paylaşıma açılır (bu sürümden önce başlamış yarım oyun da ilk
      // açılışta); sonraki her değişiklik sunucuya gönderilir.
      if (!syncer.shareOf(session.id)) syncer.activate(session.id)
      else if (previous.current !== session && previous.current?.id === session.id) syncer.touch(session.id)
    }
    previous.current = session
  }, [session, storage, syncer])

  useEffect(() => {
    saveHistory(storage, history)
  }, [history, storage])

  // Bekleyen değişiklikler: sayfa açılınca, bağlantı gelince ve sekme öne gelince gönderilir.
  useEffect(() => {
    const flush = () => syncer.flush()
    const onVisibility = () => document.visibilityState === 'visible' && flush()
    flush()
    window.addEventListener('online', flush)
    // Bazı telefonlarda uygulama değiştirirken visibilitychange gelmeyebiliyor; pageshow ve focus da dinlenir.
    window.addEventListener('pageshow', flush)
    window.addEventListener('focus', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      syncer.stop()
      window.removeEventListener('online', flush)
      window.removeEventListener('pageshow', flush)
      window.removeEventListener('focus', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [syncer])

  const shareFor = (sid, shared = null) => {
    const record = syncer.shareOf(sid)
    return {
      // Oyun boyut sınırına yaklaştıysa tabloda önceden haber verilir.
      near: !!shared && nearWireLimit(shared),
      url: record ? shareUrl(window.location.origin, record.id) : null,
      status: syncer.statusOf(sid),
      activate: () => {
        syncer.activate(sid)
        refresh()
      },
    }
  }

  const handleStart = (config) => {
    savePrefs(storage, config)
    setSession(createSession(config))
    window.scrollTo(0, 0)
  }

  if (path === '/gecmis' || path === '/gecmis/') {
    return (
      <History
        history={history}
        currentId={session?.id}
        onOpen={(sid) => navigate(sid === session?.id ? '/' : `/gecmis/${sid}`)}
        onDelete={(sid) => {
          syncer.forget(sid)
          setHistory((h) => removeFromHistory(h, sid))
        }}
        onBack={() => navigate('/')}
      />
    )
  }

  const past = /^\/gecmis\/([^/]+)\/?$/.exec(path)
  if (past) {
    const item = history.find((h) => h.session.id === past[1] && h.session.id !== session?.id)
    if (item) {
      return (
        <Board
          key={item.session.id}
          session={item.session}
          onChange={() => {}}
          onNewGame={() => {}}
          readOnly
          share={shareFor(item.session.id)}
          back={{ label: 'Geçmiş', onClick: () => navigate('/gecmis') }}
          banner={
            <p className="banner" role="status">
              <span className="badge">Geçmiş</span>
              <span>Bu cihazda kayıtlı eski bir oyun. Salt okunur.</span>
              <button type="button" className="link-btn" onClick={() => setReopen(item.session)}>
                Bu oyunu yeniden aç
              </button>
            </p>
          }
          overlay={
            reopen && (
              <ConfirmDialog
                title="Bu oyun yeniden açılsın mı?"
                body={reopenNote(session)}
                confirmLabel="Yeniden aç"
                onCancel={() => setReopen(null)}
                onConfirm={() => {
                  // Etkin oyun (eli varsa) zaten Geçmiş'te durur; yeniden açılan oyun aynı linkle eşitlenmeye devam eder.
                  setSession(reopen)
                  setReopen(null)
                  navigate('/')
                }}
              />
            )
          }
        />
      )
    }
  }

  if (!session) {
    return (
      <Setup
        onStart={handleStart}
        onOpenHistory={history.length ? () => navigate('/gecmis') : null}
        onOpenRules={() => navigate(RULES_PATH)}
      />
    )
  }

  return (
    <Board
      key={session.id}
      session={session}
      onChange={setSession}
      onNewGame={() => setSession(null)}
      share={shareFor(session.id, session)}
      onOpenHistory={() => navigate('/gecmis')}
    />
  )
}

// Sayfa doğrudan /kurallar adresinde açıldıysa "geri" gidilecek bir uygulama ekranı yoktur.
const openedOnRules = window.location.pathname.startsWith(RULES_PATH)

function App() {
  const path = usePath()
  const cameFromApp = useRef(!openedOnRules)
  useEffect(() => {
    if (!path.startsWith(RULES_PATH)) cameFromApp.current = true
  }, [path])
  const shareId = shareIdFromPath(path)
  if (shareId) return <Viewer id={shareId} />
  if (path.startsWith('/oyun/')) {
    // Bozuk ya da eksik kopyalanmış link.
    return <Viewer id="gecersiz" />
  }
  const question = questionFromPath(path)
  if (question) return <Question question={question} />
  if (path.startsWith(RULES_PATH)) {
    // Bilinmeyen bir soru adresi de kural defterini açar.
    // Uygulamanın içinden gelindiyse geri dön (oyun ya da izleme ekranı), yoksa ana sayfayı aç.
    return <Rules onBack={() => (cameFromApp.current ? window.history.back() : navigate('/'))} />
  }
  return <Device path={path} />
}

export default App
