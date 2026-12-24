import React from 'react'
import { ranking, sessionRanks, sideTotals, sides as sidesOf } from '../lib/scoring.js'
import { playerStats, sideStats } from '../lib/stats.js'

const fmt = (n) => (n === null || n === undefined ? '–' : n < 0 ? `−${Math.abs(n)}` : String(n))
const fmtAvg = (n) => (n === null ? '–' : String(n).replace('.', ','))
const count = (n) => (n ? String(n) : '–')
const tone = (n) => (typeof n === 'number' && n < 0 ? 'neg' : undefined)

/** Oyuncu ve çift bazlı analiz tablosu. `partis`: kapsamdaki partiler (tek parti ya da bütün oturum). */
function Analysis({ session, partis, title }) {
  const { players, teams } = session
  const isTeam = session.mode === 'team'
  const stats = playerStats(partis, players, teams)
  const sideList = sidesOf(session)
  const playerTotals = Object.fromEntries(players.map((p) => [p.id, stats[p.id].total]))
  const totals = sideTotals(sideList, playerTotals)
  // Bütün oturumun sırası şampiyon kuralıyla aynıdır (önce alınan parti, eşitse toplam); tek partide toplama bakılır.
  const whole = partis === session.partis && partis.length > 1
  const rankOf = whole ? sessionRanks(session) : Object.fromEntries(ranking(sideList, totals).map((r) => [r.id, r.rank]))
  const hands = partis.reduce((n, p) => n + p.hands.length, 0)
  const teamIndexOf = {}
  if (isTeam) teams.forEach((ids, t) => ids.forEach((id) => (teamIndexOf[id] = t)))

  const any = (key) => players.some((p) => stats[p.id][key] > 0)

  const rows = [
    { label: 'Toplam', cell: (s) => fmt(s.total), tone: (s) => tone(s.total), strong: true },
    !isTeam && { label: 'Sıra', cell: (s, p) => `${rankOf[p.id]}.` },
    { label: 'Bitti', cell: (s) => count(s.bitirme) },
    { label: 'Çifte bitiş', cell: (s) => count(s.cifte) },
    // Seyrek olanlar yalnızca yaşandıysa satır alır.
    any('okeyle') && { label: 'Okeyle bitiş', cell: (s) => count(s.okeyle) },
    any('elden') && { label: 'Elden bitiş', cell: (s) => count(s.elden) },
    { label: 'Açamadı', cell: (s) => count(s.acamadi) },
    any('ciftAcma') && { label: 'Çiftten açtı', cell: (s) => count(s.ciftAcma) },
    { label: 'Ort. elde kalan', cell: (s) => fmtAvg(s.avgKalan) },
    { label: 'Ceza adedi', cell: (s) => count(s.cezaCount), tone: (s) => (s.cezaCount ? 'pen' : undefined) },
    { label: 'Ceza toplamı', cell: (s) => count(s.cezaTotal), tone: (s) => (s.cezaTotal ? 'pen' : undefined) },
    { label: 'Rekor', cell: (s) => count(s.rekor) },
    { label: 'En iyi el', cell: (s) => fmt(s.best), tone: (s) => tone(s.best) },
    { label: 'En kötü el', cell: (s) => fmt(s.worst), tone: (s) => tone(s.worst) },
  ].filter(Boolean)

  const side = isTeam ? sideStats(sideList, stats) : null
  const teamRows = [
    { label: 'Toplam', cell: (s) => fmt(s.total), tone: (s) => tone(s.total), strong: true },
    { label: 'Sıra', cell: (s, t) => `${rankOf[t.id]}.` },
    { label: 'Bitirme', cell: (s) => count(s.bitirme) },
    { label: 'Açamadı', cell: (s) => count(s.acamadi) },
    { label: 'Ceza adedi', cell: (s) => count(s.cezaCount), tone: (s) => (s.cezaCount ? 'pen' : undefined) },
    { label: 'Ceza toplamı', cell: (s) => count(s.cezaTotal), tone: (s) => (s.cezaTotal ? 'pen' : undefined) },
    { label: 'Rekor', cell: (s) => count(s.rekor) },
  ]

  return (
    <section className="analysis" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      <p className="note">
        {hands} el üzerinden. Bitti, özel bitişleri de sayar. Ortalama elde kalan, oyuncunun açtığı ama bitiremediği ellerde katlanmadan önceki puandır.
      </p>
      <div className="paper">
        <table className="grid analysis-table">
          <thead>
            <tr>
              <th scope="col" className="col-label">
                <span className="sr-only">Ölçü</span>
              </th>
              {players.map((p) => (
                <th key={p.id} scope="col">
                  {isTeam && (
                    <span className={`team-dot team-${teamIndexOf[p.id]}`} aria-hidden="true" />
                  )}
                  <span className="th-name">{p.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className={row.strong ? 'strong-row' : undefined}>
                <th scope="row" className="col-label">
                  {row.label}
                </th>
                {players.map((p) => (
                  <td key={p.id} className={row.tone?.(stats[p.id])}>
                    {row.cell(stats[p.id], p)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isTeam && (
        <div className="paper">
          <table className="grid analysis-table">
            <caption className="sr-only">Çift toplamları</caption>
            <thead>
              <tr>
                <th scope="col" className="col-label">
                  Çiftler
                </th>
                {sideList.map((t, i) => (
                  <th key={t.id} scope="col">
                    <span className={`team-dot team-${i}`} aria-hidden="true" />
                    <span className="th-name">{t.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {teamRows.map((row) => (
                <tr key={row.label} className={row.strong ? 'strong-row' : undefined}>
                  <th scope="row" className="col-label">
                    {row.label}
                  </th>
                  {sideList.map((t) => (
                    <td key={t.id} className={row.tone?.(side[t.id])}>
                      {row.cell(side[t.id], t)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default Analysis
