import React from 'react'
import { handLines, handScore } from '../lib/scoring.js'
import { usePanel } from '../lib/panel.js'

const fmt = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n))
const signed = (n) => (n > 0 ? `+${n}` : fmt(n))

/** Bir elin kalem kalem dökümü. İtirazlarda bakılır; düzeltme buradan açılır. */
function HandDetail({ title, players, teams, teamIndexOf, hand, onEdit, onClose }) {
  const headingRef = usePanel(onClose, { lockScroll: true })

  return (
    <div className="sheet" role="dialog" aria-labelledby="detail-title">
      <header className="sheet-head">
        <h2 id="detail-title" tabIndex={-1} ref={headingRef}>
          {title}
        </h2>
        <button type="button" className="link-btn" onClick={onClose}>
          Kapat
        </button>
      </header>

      <div className="sheet-body">
        {players.map((p) => {
          const score = handScore(hand, p.id)
          const lines = handLines(hand, p.id, teams)
          const team = teamIndexOf?.[p.id]
          return (
            <section key={p.id} className="block" aria-label={p.name}>
              <div className="block-head">
                <h3 className="block-name">
                  {team !== undefined && (
                    <span className={`team-dot team-${team}`} aria-hidden="true" />
                  )}
                  <span>{p.name}</span>
                </h3>
                <span className={score < 0 ? 'net neg' : 'net'}>{fmt(score)}</span>
              </div>
              <ul className="lines">
                {lines.map((line, i) => (
                  <li key={i} className={`line line-${line.kind}`}>
                    <span>{line.label}</span>
                    <span className="line-value">
                      {line.kind === 'carpan'
                        ? `× ${line.value}`
                        : line.kind === 'ara' || line.kind === 'ara-bitti'
                          ? `= ${fmt(line.value)}`
                          : line.kind === 'ceza' || line.kind === 'rekor'
                            ? signed(line.value)
                            : fmt(line.value)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      {onEdit && (
        <footer className="sheet-foot">
          <button type="button" className="btn btn-primary btn-block" onClick={onEdit}>
            Bu eli düzelt
          </button>
        </footer>
      )}
    </div>
  )
}

export default HandDetail
