import React, { useMemo, useState } from 'react'
import ThemeToggle from './ThemeToggle'
import ConfirmDialog from './ConfirmDialog'
import { careerStats, describeSession } from '../lib/history.js'

const fmt = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n))
const fmtAvg = (n) => (n === null ? '–' : fmt(n).replace('.', ','))
const count = (n) => (n ? String(n) : '–')
const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' })

/** Bu cihazda tutulan oyunların listesi ve oturumları kapsayan oyuncu istatistiği. */
function History({ history, currentId, onOpen, onDelete, onBack }) {
  const [confirm, setConfirm] = useState(null)
  const stats = useMemo(() => careerStats(history.map((h) => h.session)), [history])

  return (
    <main className="page history">
      <header className="top">
        <h1 className="app-title">Geçmiş</h1>
        <div className="top-actions">
          <button type="button" className="link-btn" onClick={onBack}>
            Geri
          </button>
          <ThemeToggle />
        </div>
      </header>

      {history.length === 0 ? (
        <p className="lead-text">
          Henüz kayıtlı oyun yok. En az bir eli girilen her oyun burada, bu cihazda saklanır.
        </p>
      ) : (
        <div className="history-cols">
          <section aria-label="Oyunlar">
            <p className="note">Oyunlar yalnızca bu cihazda saklanır. Bakmak için dokun; açılan oyunu oradan yeniden açıp sürdürebilirsin.</p>
            <ul className="history-list">
              {history.map(({ session }) => {
                const d = describeSession(session)
                const date = new Date(session.createdAt)
                const current = session.id === currentId
                const state = current && !d.done ? 'Sürüyor' : d.done ? null : 'Bitirilmedi'
                return (
                  <li key={session.id} className="history-item">
                    <button type="button" className="history-open" onClick={() => onOpen(session.id)}>
                      <span className="history-meta">
                        <span>
                          {dateFmt.format(date)}, {timeFmt.format(date)}
                        </span>
                        <span className="muted">
                          {session.mode === 'team' ? 'Eşli' : 'Tekli'}
                          {session.cezasiz === true ? ', cezasız' : ''} · {d.partiCount} parti, {d.handCount} el
                          {state ? ` · ${state}` : ''}
                        </span>
                      </span>
                      <span className="history-rows">
                        {d.rows.map((row) => (
                          <span key={row.id} className={row.champion ? 'history-row champion' : 'history-row'}>
                            <span className="history-name">
                              {row.name}
                              {row.champion && <span className="history-tag">{d.tie ? 'berabere' : 'şampiyon'}</span>}
                            </span>
                            <span className="history-score">
                              <span className="muted">{row.partiWins} parti</span>
                              <strong className={row.total < 0 ? 'neg' : undefined}>{fmt(row.total)}</strong>
                            </span>
                          </span>
                        ))}
                      </span>
                    </button>
                    {!current && (
                      <button
                        type="button"
                        className="link-btn history-delete"
                        aria-label={`${dateFmt.format(date)} tarihli oyunu sil`}
                        onClick={() =>
                          setConfirm({
                            title: 'Bu oyun geçmişten silinsin mi?',
                            body: 'Oyun bu cihazdan silinir ve geri getirilemez. Paylaşılmış linki varsa açılmaya devam eder.',
                            run: () => onDelete(session.id),
                          })
                        }
                      >
                        Sil
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="analysis" aria-label="Oyuncu istatistikleri">
            <h2 className="section-title">Oyuncular</h2>
            <p className="note">
              Bu cihazdaki {history.length} oyun üzerinden; oyuncular isimle eşleştirilir. Ortalama, el başına puandır
              (düşük iyi).
            </p>
            <div className="paper">
              <table className="grid analysis-table career-table">
                <thead>
                  <tr>
                    <th scope="col" className="col-label">
                      Oyuncu
                    </th>
                    <th scope="col">Oyun</th>
                    <th scope="col">Şamp.</th>
                    <th scope="col">Parti</th>
                    <th scope="col">Ort.</th>
                    <th scope="col">Bitti</th>
                    <th scope="col">Rekor</th>
                    <th scope="col" className="extra-col">
                      Ceza
                    </th>
                    <th scope="col" className="extra-col">
                      El
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stats.map((row) => (
                    <tr key={row.name}>
                      <th scope="row" className="col-label">
                        {row.name}
                      </th>
                      <td>{row.sessions}</td>
                      <td>{count(row.championships)}</td>
                      <td>{count(row.partiWins)}</td>
                      <td className={row.avg < 0 ? 'neg' : undefined}>{fmtAvg(row.avg)}</td>
                      <td>{count(row.finishes)}</td>
                      <td>{count(row.rekor)}</td>
                      <td className={row.cezaCount ? 'extra-col pen' : 'extra-col'}>{count(row.cezaCount)}</td>
                      <td className="extra-col">{row.hands}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          body={confirm.body}
          confirmLabel="Sil"
          danger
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

export default History
