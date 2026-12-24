import React from 'react'
import AskBox from './AskBox'
import { RULES_PATH } from '../lib/rules.js'
import { usePanel } from '../lib/panel.js'

/** Oyun ekranından açılan "Kurala sor" bölmesi. */
function AskPanel({ cezali, onClose, onOpenRules }) {
  const headingRef = usePanel(onClose)

  return (
    <div className="sheet" role="dialog" aria-labelledby="ask-title">
      <header className="sheet-head">
        <h2 id="ask-title" tabIndex={-1} ref={headingRef}>
          Kurala sor
        </h2>
        <button type="button" className="link-btn" onClick={onClose}>
          Kapat
        </button>
      </header>
      <div className="sheet-body share-body">
        <p>
          Masada bir kural tartışması mı çıktı? Sorunu yaz, metni kopyala ve kullandığın yapay zekâya
          yapıştır; cevabı kural defterine göre verir.
        </p>
        <AskBox idPrefix="panel-ask" cezali={cezali} />
        <p>
          <a
            className="link-btn inline-link"
            href={RULES_PATH}
            onClick={(e) => {
              e.preventDefault()
              onOpenRules()
            }}
          >
            Kural defterini oku
          </a>
        </p>
      </div>
    </div>
  )
}

export default AskPanel
