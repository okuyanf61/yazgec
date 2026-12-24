import React from 'react'
import { usePanel } from '../lib/panel.js'

const COLORS = ['r', 'b', 'y', 'k']
const upper = (text) => text.toLocaleUpperCase('tr')

// Arkada düşen süs taşları: yerleri ve hızları sabit, her açılışta aynı.
const RAIN = Array.from({ length: 16 }, (_, i) => ({
  ch: '101OKEY'[i % 7],
  color: COLORS[i % COLORS.length],
  style: {
    left: `${(i * 37) % 96}%`,
    animationDuration: `${3 + (i % 5) * 0.7}s`,
    animationDelay: `${-(i % 7) * 0.6}s`,
  },
}))

/**
 * Şampiyon anı: oturum bitince bir kez açılır. Ad okey taşlarıyla, taş taş çevrilerek yazılır.
 * Kapatılabilir (düğme, Esc ya da boşluğa dokunma); hareket azaltma ayarında taşlar yerinde durur.
 */
function ChampionMoment({ kicker, name, detail, onClose }) {
  const closeRef = usePanel(onClose)

  // Adlar arasındaki virgül taş olmaz.
  const words = upper(name.replace(/[,.;]/g, ' ')).split(/\s+/).filter(Boolean)
  const longest = Math.max(3, ...words.map((w) => [...w].length))
  let n = 0

  return (
    <div
      className="champion"
      role="dialog"
      aria-label={`${kicker}: ${name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="champion-rain" aria-hidden="true">
        {RAIN.map((t, i) => (
          <span key={i} className={`tile tile-${t.color}`} style={t.style}>
            {t.ch}
          </span>
        ))}
      </div>
      <div className="champion-kicker" aria-hidden="true">
        {[...upper(kicker)].map((ch, i) => (
          <span key={i} className="tile" style={{ animationDelay: `${0.7 + i * 0.05}s` }}>
            {ch}
          </span>
        ))}
      </div>
      <div className="champion-name" style={{ '--n': longest }} aria-hidden="true">
        {words.map((word, w) => (
          <span key={w} className="champion-word">
            {[...word].map((ch, i) => {
              const k = n++
              return (
                <span
                  key={i}
                  className={`tile tile-${COLORS[k % COLORS.length]}`}
                  style={{ animationDelay: `${Math.min(k * 0.18, 1.6)}s` }}
                >
                  {ch}
                </span>
              )
            })}
          </span>
        ))}
      </div>
      {detail && <p className="champion-score">{detail}</p>}
      <div className="champion-actions">
        <button type="button" ref={closeRef} onClick={onClose}>
          Tabloya dön
        </button>
      </div>
    </div>
  )
}

export default ChampionMoment
