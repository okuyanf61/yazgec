import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Wordmark from './Wordmark'
import ChampionMoment from './ChampionMoment'
import HandSheet from './HandSheet'
import HandDetail from './HandDetail'
import Analysis from './Analysis'
import ConfirmDialog from './ConfirmDialog'
import ThemeToggle from './ThemeToggle'
import SharePanel from './SharePanel'
import AskPanel from './AskPanel'
import { navigate } from '../lib/router.js'
import { usePanel } from '../lib/panel.js'
import { RULES_PATH } from '../lib/rules.js'
import { cezaCount, entryOf, handScore, isPartiDone, leaders, sessionResult } from '../lib/scoring.js'
import {
  activeParti,
  addHand,
  canAddParti,
  canExtendParti,
  canFinishSession,
  endPartiEarly,
  extendParti,
  finishSession,
  isCezali,
  setCezali,
  startNextParti,
  undoLastHand,
  updateHand,
} from '../lib/session.js'

const fmt = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n))
const joinNames = (names) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}`

function ScoreTable({ session, parti, partiIndex, result, teamIndexOf, leaderPlayerIds, onOpenHand }) {
  const { players } = session
  const pr = result.partiResults[partiIndex]
  const isTeam = session.mode === 'team'
  const showOverall = session.partis.length > 1
  const emptyRows = isPartiDone(parti) ? 0 : Math.max(0, parti.target - parti.hands.length)
  const lead = (id) => (leaderPlayerIds.includes(id) ? ' lead' : '')
  const neg = (n) => (n < 0 ? ' neg' : '')

  return (
    <div className="paper">
      <table className="grid score-table">
        <caption className="sr-only">
          {partiIndex + 1}. parti puanları. Düşük puan iyidir.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="col-label">
              El
            </th>
            {players.map((p) => (
              <th key={p.id} scope="col" className={lead(p.id).trim() || undefined}>
                {isTeam && (
                  <span className={`team-dot team-${teamIndexOf[p.id]}`} aria-hidden="true" />
                )}
                <span className="th-name">{p.name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {parti.hands.map((hand, i) => (
            <tr key={hand.id} className="hand-row" onClick={() => onOpenHand(hand.id)}>
              <th scope="row" className="col-label">
                <button type="button" className="row-btn" aria-label={`${i + 1}. elin ayrıntısı`}>
                  {i + 1}
                </button>
              </th>
              {players.map((p) => {
                const e = entryOf(hand, p.id)
                const score = handScore(hand, p.id)
                const cezali = cezaCount(e) > 0
                const cls = cezali ? 'pen' : score < 0 ? 'neg' : undefined
                return (
                  <td key={p.id} className={cls}>
                    {fmt(score)}
                    {e.rekor && (
                      <sup className="rekor-mark">
                        <span aria-hidden="true">★</span>
                        <span className="sr-only"> rekor</span>
                      </sup>
                    )}
                    {cezali && <span className="sr-only"> cezalı</span>}
                  </td>
                )
              })}
            </tr>
          ))}
          {Array.from({ length: emptyRows }, (_, i) => (
            <tr key={`bos-${i}`} className="empty-row" aria-hidden="true">
              <th className="col-label">{parti.hands.length + i + 1}</th>
              {players.map((p) => (
                <td key={p.id} />
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="col-label">
              {showOverall ? 'Parti' : 'Toplam'}
            </th>
            {players.map((p) => (
              <td key={p.id} className={`total${neg(pr.playerTotals[p.id])}${showOverall ? '' : lead(p.id)}`}>
                {fmt(pr.playerTotals[p.id])}
              </td>
            ))}
          </tr>
          {showOverall && (
            <tr>
              <th scope="row" className="col-label">
                Genel
              </th>
              {players.map((p) => (
                <td key={p.id} className={`total${neg(result.playerTotals[p.id])}${lead(p.id)}`}>
                  {fmt(result.playerTotals[p.id])}
                </td>
              ))}
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  )
}

/** Analiz bölmesi: öbür bölmeler gibi açılınca odağı alır, Escape ile kapanır. */
function AnalysisPane({ onClose, children }) {
  const headingRef = usePanel(onClose)
  return (
    <div className="sheet" role="dialog" aria-labelledby="analysis-title">
      <header className="sheet-head">
        <h2 id="analysis-title" tabIndex={-1} ref={headingRef}>
          Analiz
        </h2>
        <button type="button" className="link-btn" onClick={onClose}>
          Kapat
        </button>
      </header>
      <div className="sheet-body">{children}</div>
    </div>
  )
}

const SYNC_NOTE = {
  waiting: 'Paylaşım: sunucuya ulaşılamadı. Oyun bu cihazda kayıtlı, bağlantı gelince gönderilecek.',
  rejected: 'Paylaşım: bu link buradan güncellenemiyor.',
  invalid: 'Paylaşım: sunucu son değişikliği kabul etmedi.',
  too_big:
    'Paylaşım durdu: oyun link için fazla uzadı. Skor bu cihazda eksiksiz tutuluyor; link son gönderilen skorda kaldı.',
}
const NEAR_NOTE =
  'Paylaşım: oyun çok uzadı. Birkaç parti sonra link güncellenmeyi bırakır; skor bu cihazda tutulmaya devam eder.'


/**
 * Skor tablosu ekranı.
 * readOnly: izleme ve geçmiş ekranlarında hiçbir şey değiştirilemez (düğmeler çizilmez).
 * share: { url, status, activate } paylaşım paneli için; yoksa paylaşım düğmesi çıkmaz.
 * banner: başlığın altındaki durum satırı. back: { label, href | onClick } sol üstteki çıkış.
 */
function Board({
  session,
  onChange,
  onNewGame,
  readOnly = false,
  share = null,
  banner = null,
  back = null,
  onOpenHistory = null,
  overlay = null,
}) {
  const [viewId, setViewId] = useState(() => activeParti(session).id)
  const [detail, setDetail] = useState(null) // { partiId, handId }
  const [sheet, setSheet] = useState(null) // { partiId, handId | null }
  const [analysis, setAnalysis] = useState(null) // 'parti' | 'oturum'
  const [confirm, setConfirm] = useState(null)
  const [sharing, setSharing] = useState(false)
  const [asking, setAsking] = useState(false)

  // İzleyen ekran oyunu takip eder: yeni parti başlayınca ona geçer.
  const partiCount = session.partis.length
  useEffect(() => {
    if (readOnly) setViewId(activeParti(session).id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, partiCount])

  const openShare = () => {
    share.activate()
    setAsking(false)
    setSharing(true)
  }

  const result = useMemo(() => sessionResult(session), [session])

  // Şampiyon anı yalnızca oturum bu ekran açıkken bittiğinde açılır; bitmiş bir oyun
  // (geçmişten ya da linkten) açıldığında kendiliğinden oynamaz.
  const [celebrate, setCelebrate] = useState(false)
  const wasDone = useRef(result.done)
  useEffect(() => {
    if (result.done && !wasDone.current) setCelebrate(true)
    if (!result.done) setCelebrate(false)
    wasDone.current = result.done
  }, [result.done])
  const closeCelebrate = useCallback(() => setCelebrate(false), [])
  const active = activeParti(session)
  const viewIndex = Math.max(0, session.partis.findIndex((p) => p.id === viewId))
  const view = session.partis[viewIndex]
  const viewResult = result.partiResults[viewIndex]
  const isTeam = session.mode === 'team'
  const cezali = isCezali(session)
  const sideName = Object.fromEntries(result.sides.map((s) => [s.id, s.name]))

  const teamIndexOf = useMemo(() => {
    if (!isTeam) return undefined
    const map = {}
    session.teams.forEach((ids, t) => ids.forEach((id) => (map[id] = t)))
    return map
  }, [session.teams, isTeam])

  const activeDone = isPartiDone(active)
  const multi = session.partis.length > 1
  const activeIndex = session.partis.indexOf(active)
  const totalHands = session.partis.reduce((n, p) => n + p.hands.length, 0)

  // Önde olan: tek partide parti toplamına göre; birden fazla parti varsa şampiyon kuralıyla aynı
  // ölçüte göre (önce alınan parti, eşitse genel toplam), yoksa ekranda önde görünenle şampiyon ayrışırdı.
  const hasScores = multi ? totalHands > 0 : view.hands.length > 0
  const leaderIds = !hasScores
    ? []
    : multi
      ? result.standings.filter((s) => s.rank === 1).map((s) => s.id)
      : leaders(result.sides, viewResult.totals)
  const soloLeader = leaderIds.length === 1
  // Tekli oyunda öndeki oyuncunun sütunu, eşli oyunda öndeki çiftin satırı işaretlenir.
  const leaderPlayerIds = soloLeader && !isTeam ? [leaderIds[0]] : []

  const openNewHand = () => {
    setSharing(false)
    setAsking(false)
    setViewId(active.id)
    setSheet({ partiId: active.id, handId: null })
  }

  const saveHand = (entries) => {
    const { partiId, handId } = sheet
    const next = handId
      ? updateHand(session, partiId, handId, entries)
      : addHand(session, partiId, entries)
    onChange(next)
    setSheet(null)
    setDetail(null)
    setViewId(partiId)
    window.scrollTo(0, 0)
  }

  const nextParti = () => {
    const next = startNextParti(session)
    onChange(next)
    setViewId(next.partis[next.partis.length - 1].id)
    window.scrollTo(0, 0)
  }

  const addExtraHand = () => {
    onChange(extendParti(session, active.id))
    setViewId(active.id)
    setSheet({ partiId: active.id, handId: null })
  }

  const finish = () => {
    const next = finishSession(session)
    onChange(next)
    // Boş son parti atıldıysa gösterilen parti kalanların sonuncusu olur.
    if (!next.partis.some((p) => p.id === viewId)) setViewId(next.partis[next.partis.length - 1].id)
    window.scrollTo(0, 0)
  }

  const askUndo = () =>
    setConfirm({
      title: 'Son el geri alınsın mı?',
      body: `${activeIndex + 1}. partinin ${active.hands.length}. eli silinir.`,
      confirmLabel: 'Eli sil',
      danger: true,
      run: () => {
        onChange(undoLastHand(session, active.id))
        setViewId(active.id)
      },
    })

  const askEndEarly = () =>
    setConfirm({
      title: 'Parti şimdi bitsin mi?',
      body: `${activeIndex + 1}. parti ${active.hands.length} elle biter. Sonradan el ekleyebilirsin.`,
      confirmLabel: 'Partiyi bitir',
      run: () => onChange(endPartiEarly(session, active.id)),
    })

  // Oyun çeşidi yanlış seçildiyse yeni oyun başlatmadan düzeltilir; girilmiş eller değişmez.
  const askVariant = () =>
    setConfirm({
      title: cezali ? 'Oyun cezasız mı?' : 'Oyun cezalı mı?',
      body: cezali
        ? 'Bundan sonraki ellerde çiftten 101 ve üstü kalana ceza kendiliğinden yazılmaz. Girilmiş eller değişmez.'
        : 'Bundan sonraki ellerde çiftten açıp elinde 101 ve üstü kalana 101 ceza kendiliğinden yazılır. Girilmiş eller değişmez.',
      confirmLabel: cezali ? 'Cezasız yap' : 'Cezalı yap',
      run: () => onChange(setCezali(session, !cezali)),
    })

  const askNewGame = () =>
    setConfirm({
      title: 'Yeni oyun başlasın mı?',
      body:
        totalHands > 0
          ? 'Bu oyun kapanır; girilen eller Geçmiş’te durur. İsimler ve ayarlar kurulumda hazır gelir.'
          : 'Bu oyun kapanır. İsimler ve ayarlar kurulumda hazır gelir.',
      confirmLabel: 'Yeni oyun',
      run: onNewGame,
    })

  const findHand = (ref) => {
    if (!ref) return {}
    const parti = session.partis.find((p) => p.id === ref.partiId)
    const hand = ref.handId ? parti?.hands.find((h) => h.id === ref.handId) : null
    const partiNo = session.partis.indexOf(parti) + 1
    const handNo = hand ? parti.hands.indexOf(hand) + 1 : parti.hands.length + 1
    return { parti, hand, label: `${partiNo}. parti, ${handNo}. el` }
  }
  const detailRef = findHand(detail)
  const sheetRef = findHand(sheet)

  let headline = null
  if (result.done) {
    headline = result.champion ? (
      <div className="headline" role="status">
        <span className="kicker">Şampiyon</span>
        <strong className="headline-name win">{sideName[result.champion]}</strong>
      </div>
    ) : (
      <div className="headline" role="status">
        <span className="kicker">Berabere</span>
        <strong className="headline-name">
          {joinNames(result.champions.map((id) => sideName[id]))}
        </strong>
        <span className="note">Puanlar eşit, tek şampiyon yok.</span>
      </div>
    )
  } else if (viewResult.done) {
    headline = (
      <div className="headline" role="status">
        <span className="kicker">
          {viewResult.winner ? `${viewIndex + 1}. partiyi alan` : `${viewIndex + 1}. parti berabere`}
        </span>
        <strong className="headline-name">
          {viewResult.winner
            ? sideName[viewResult.winner]
            : joinNames(viewResult.winners.map((id) => sideName[id]))}
        </strong>
      </div>
    )
  }

  const leadRule = multi ? 'Çok parti alan önde; eşitse toplamı düşük olan.' : 'Düşük puan kazanır.'
  let summary
  if (totalHands === 0 && readOnly) {
    summary = 'Henüz el girilmedi. Düşük puan kazanır.'
  } else if (totalHands === 0) {
    summary = 'İlk eli girmek için aşağıdaki butona bas. Kaydettiğin ele dokununca ayrıntısını görürsün.'
  } else if (!hasScores) {
    summary = 'Bu partide henüz el yok. Düşük puan kazanır.'
  } else if (soloLeader) {
    summary = `${sideName[leaderIds[0]]} önde. ${leadRule}`
  } else {
    summary = `${joinNames(leaderIds.map((id) => sideName[id]))} başa baş. ${leadRule}`
  }

  const partiWinsText = result.sides
    .filter((s) => result.partiWins[s.id] > 0)
    .map((s) => `${s.name} ${result.partiWins[s.id]}`)
    .join(', ')

  const viewDone = viewResult.done
  const inlineScope = result.done && multi ? 'oturum' : 'parti'

  const pane =
    sheet && sheetRef.parti && !readOnly
      ? 'sheet'
      : asking
        ? 'ask'
        : sharing && share
          ? 'share'
          : detail && detailRef.hand
            ? 'detail'
            : analysis
              ? 'analysis'
              : null
  // Sonuç resmi: oturum bittiyse bütün oturum (tek partiliyse o parti), yoksa bakılan bitmiş parti.
  const shareImage = result.done
    ? { partiIndex: multi ? null : 0 }
    : viewDone
      ? { partiIndex: viewIndex }
      : null
  const syncNote = share && !readOnly ? SYNC_NOTE[share.status] || (share.near ? NEAR_NOTE : null) : null
  const nextLabel = `${activeIndex + 1}. parti, ${active.hands.length + 1}. el`

  // Telefonda tek sütun: tablo üstte, bölme içeriği altında; el girişi, ayrıntı ve analiz tam ekran açılır.
  // Geniş ekranda iki bölme: tablo solda hep görünür, aynı içerik sağ bölmede açılır (bkz. styles.css).
  // Skor değişince ekran okuyucuya kısa bir duyuru: tablo sessizce değişmesin (izleyen ekranda da).
  const scoreText = result.sides.map((s) => `${s.name} ${fmt(result.totals[s.id])}`).join(', ')
  const [announce, setAnnounce] = useState('')
  const lastScore = useRef(`${totalHands}|${scoreText}`)
  useEffect(() => {
    const now = `${totalHands}|${scoreText}`
    if (now === lastScore.current) return
    lastScore.current = now
    setAnnounce(totalHands ? `Skor güncellendi. ${scoreText}.` : 'Skor sıfırlandı.')
  }, [totalHands, scoreText])
  return (
    <main className={readOnly ? 'page board read-only' : 'page board'}>
      <p className="sr-only" role="status">
        {announce}
      </p>
      <header className="top">
        <Wordmark />
        <div className="top-actions">
          {share && (
            <button type="button" className="link-btn share-btn" onClick={openShare}>
              {share.status && (
                <span className={`sync-dot sync-${share.status}`} aria-hidden="true" />
              )}
              Paylaş
            </button>
          )}
          {back &&
            (back.href ? (
              <a className="link-btn" href={back.href}>
                {back.label}
              </a>
            ) : (
              <button type="button" className="link-btn" onClick={back.onClick}>
                {back.label}
              </button>
            ))}
          {!readOnly && (
            <button type="button" className="link-btn" onClick={askNewGame}>
              Yeni oyun
            </button>
          )}
          <ThemeToggle />
        </div>
      </header>

      {banner}

      <div className="board-cols">
        <div className="col-main">
          {headline && <div className="narrow-only">{headline}</div>}

          {multi ? (
            <nav className="parti-tabs" aria-label="Partiler">
              {session.partis.map((p, i) => {
                const r = result.partiResults[i]
                const status = r.done
                  ? r.winner
                    ? sideName[r.winner]
                    : 'berabere'
                  : `${p.hands.length}/${p.target} el`
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={p.id === view.id ? 'tab active' : 'tab'}
                    aria-current={p.id === view.id ? 'true' : undefined}
                    onClick={() => setViewId(p.id)}
                  >
                    <span className="tab-title">{i + 1}. parti</span>
                    <span className="tab-status">{status}</span>
                  </button>
                )
              })}
            </nav>
          ) : (
            <p className="parti-line">
              1. parti
              <span className="muted">
                {' '}
                · {view.hands.length}/{Math.max(view.target, view.hands.length)} el
              </span>
            </p>
          )}

          <ScoreTable
            session={session}
            parti={view}
            partiIndex={viewIndex}
            result={result}
            teamIndexOf={teamIndexOf}
            leaderPlayerIds={leaderPlayerIds}
            onOpenHand={(handId) => {
              // Geniş ekranda tablo el girerken de görünür: yarım kalan girişi yanlış dokunuşla silme.
              if (sheet) return
              setAnalysis(null)
              setSharing(false)
              setAsking(false)
              setDetail({ partiId: view.id, handId })
            }}
          />

          <p className="summary">{summary}</p>
          <p className="note variant-line">
            {cezali ? 'Cezalı oyun.' : 'Cezasız oyun.'}
            {!readOnly && (
              <button type="button" className="link-btn" onClick={askVariant}>
                Değiştir
              </button>
            )}
          </p>
          {multi && partiWinsText && <p className="note">Alınan partiler: {partiWinsText}.</p>}
          {syncNote && (
            <p className="note sync-note" role="status">
              {syncNote}
            </p>
          )}
        </div>

        <aside className="col-side" aria-label="El girişi ve ayrıntılar">
          <div className={pane ? 'side-idle wide-hidden' : 'side-idle'}>
            <div className="side-scroll">
              <div className="wide-only">
                {headline || (
                  <div className="headline">
                    <span className="kicker">Sırada</span>
                    <strong className="headline-name">{nextLabel}</strong>
                  </div>
                )}
              </div>

              {isTeam && (
                <ul className="team-totals" aria-label="Çift toplamları">
                  {result.sides.map((s, t) => (
                    <li key={s.id} className={soloLeader && leaderIds[0] === s.id ? 'lead' : undefined}>
                      <span className={`team-dot team-${t}`} aria-hidden="true" />
                      <span className="team-names">{s.name}</span>
                      <span className="team-score">
                        {multi && <span className="muted">Parti </span>}
                        <strong className={viewResult.totals[s.id] < 0 ? 'neg' : undefined}>
                          {fmt(viewResult.totals[s.id])}
                        </strong>
                      </span>
                      {multi && (
                        <span className="team-score">
                          <span className="muted">Genel </span>
                          <strong className={result.totals[s.id] < 0 ? 'neg' : undefined}>
                            {fmt(result.totals[s.id])}
                          </strong>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <div className="secondary-actions">
                {totalHands > 0 && !viewDone && (
                  <button
                    type="button"
                    className="link-btn narrow-only"
                    onClick={() => setAnalysis(multi ? 'oturum' : 'parti')}
                  >
                    Analiz
                  </button>
                )}
                {share && viewDone && !result.done && (
                  <button type="button" className="link-btn" onClick={openShare}>
                    Sonucu paylaş
                  </button>
                )}
                {!readOnly && active.hands.length > 0 && (
                  <button type="button" className="link-btn" onClick={askUndo}>
                    Son eli geri al
                  </button>
                )}
                {!readOnly && !activeDone && active.hands.length > 0 && (
                  <button type="button" className="link-btn" onClick={askEndEarly}>
                    Partiyi erken bitir
                  </button>
                )}
                {!readOnly && !activeDone && active.hands.length === 0 && canFinishSession(session) && (
                  <button type="button" className="link-btn" onClick={finish}>
                    Oturumu bitir
                  </button>
                )}
                {!readOnly && activeDone && canExtendParti(active) && (
                  <button type="button" className="link-btn" onClick={addExtraHand}>
                    Bu partiye el ekle
                  </button>
                )}
                {!readOnly && result.done && canAddParti(session) && (
                  <button type="button" className="link-btn" onClick={nextParti}>
                    Devam et: yeni parti
                  </button>
                )}
                <button type="button" className="link-btn" onClick={() => setAsking(true)}>
                  Kurala sor
                </button>
                {onOpenHistory && (
                  <button type="button" className="link-btn" onClick={onOpenHistory}>
                    Geçmiş
                  </button>
                )}
              </div>

              {viewDone ? (
                <>
                  <Analysis
                    session={session}
                    partis={inlineScope === 'oturum' ? session.partis : [view]}
                    title={inlineScope === 'oturum' ? 'Oturum analizi' : `${viewIndex + 1}. parti analizi`}
                  />
                  {multi && (
                    <div className="secondary-actions">
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setAnalysis(inlineScope === 'oturum' ? 'parti' : 'oturum')}
                      >
                        {inlineScope === 'oturum' ? `${viewIndex + 1}. parti analizi` : 'Bütün oturumun analizi'}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                totalHands > 0 && (
                  <div className="wide-only">
                    <Analysis
                      session={session}
                      partis={multi ? session.partis : [view]}
                      title={multi ? 'Oturum analizi' : 'Analiz'}
                    />
                  </div>
                )
              )}
            </div>

            {readOnly ? (
              share &&
              result.done && (
                <div className="action-bar">
                  <button type="button" className="btn btn-primary btn-block" onClick={openShare}>
                    Sonucu paylaş
                  </button>
                </div>
              )
            ) : (
            <div className="action-bar">
              {!activeDone ? (
                <button type="button" className="btn btn-primary btn-block" onClick={openNewHand}>
                  {multi ? `${activeIndex + 1}. parti, ` : ''}
                  {active.hands.length + 1}. eli gir
                </button>
              ) : !result.done ? (
                <div className="action-pair">
                  <button type="button" className="btn btn-block" onClick={finish}>
                    Oturumu bitir
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    onClick={nextParti}
                    disabled={!canAddParti(session)}
                    title={canAddParti(session) ? undefined : 'Bir oyunda en fazla 40 parti olur.'}
                  >
                    Sonraki parti
                  </button>
                </div>
              ) : share ? (
                <div className="action-pair">
                  <button type="button" className="btn btn-block" onClick={askNewGame}>
                    Yeni oyun
                  </button>
                  <button type="button" className="btn btn-primary btn-block" onClick={openShare}>
                    Sonucu paylaş
                  </button>
                </div>
              ) : (
                <button type="button" className="btn btn-primary btn-block" onClick={askNewGame}>
                  Yeni oyun
                </button>
              )}
            </div>
            )}
          </div>

          {pane === 'ask' && (
            <AskPanel cezali={cezali} onClose={() => setAsking(false)} onOpenRules={() => navigate(RULES_PATH)} />
          )}

          {pane === 'share' && (
            <SharePanel
              session={session}
              share={share}
              done={result.done}
              image={shareImage}
              onClose={() => setSharing(false)}
            />
          )}

          {pane === 'detail' && (
            <HandDetail
              title={detailRef.label}
              players={session.players}
              teams={session.teams}
              teamIndexOf={teamIndexOf}
              hand={detailRef.hand}
              onEdit={readOnly ? null : () => setSheet({ partiId: detail.partiId, handId: detail.handId })}
              onClose={() => setDetail(null)}
            />
          )}

          {pane === 'sheet' && (
            <HandSheet
              key={`${sheet.partiId}-${sheet.handId || 'yeni'}`}
              title={`${sheetRef.label}${sheetRef.hand ? ' (düzeltme)' : ''}`}
              players={session.players}
              teams={session.teams}
              teamIndexOf={teamIndexOf}
              hand={sheetRef.hand}
              cezali={cezali}
              onSave={saveHand}
              onCancel={() => setSheet(null)}
            />
          )}

          {pane === 'analysis' && (
            <AnalysisPane onClose={() => setAnalysis(null)}>
              {multi && (
                <div className="segmented" role="group" aria-label="Kapsam">
                  <button
                    type="button"
                    className={analysis === 'parti' ? 'seg active' : 'seg'}
                    aria-pressed={analysis === 'parti'}
                    onClick={() => setAnalysis('parti')}
                  >
                    {viewIndex + 1}. parti
                  </button>
                  <button
                    type="button"
                    className={analysis === 'oturum' ? 'seg active' : 'seg'}
                    aria-pressed={analysis === 'oturum'}
                    onClick={() => setAnalysis('oturum')}
                  >
                    Bütün oturum
                  </button>
                </div>
              )}
              <Analysis
                session={session}
                partis={analysis === 'oturum' ? session.partis : [view]}
                title={analysis === 'oturum' ? 'Oturum analizi' : `${viewIndex + 1}. parti analizi`}
              />
            </AnalysisPane>
          )}
        </aside>
      </div>

      {overlay}

      {celebrate && result.done && (
        <ChampionMoment
          kicker={result.champion ? 'Şampiyon' : 'Berabere'}
          name={joinNames(result.champions.map((id) => sideName[id]))}
          detail={
            multi
              ? `${result.partiWins[result.champions[0]]} parti · ${fmt(result.totals[result.champions[0]])}`
              : fmt(result.totals[result.champions[0]])
          }
          onClose={closeCelebrate}
        />
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.confirmLabel}
          danger={confirm.danger}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const run = confirm.run
            setConfirm(null)
            run()
          }}
        />
      )}
    </main>
  )
}

export default Board
