import React, { useRef, useState } from 'react'
import { askPrompt } from '../lib/rules.js'

/**
 * "Kurala sor": soruyu ve kural defterini tek metin halinde kopyalar; kullanıcı bunu
 * kullandığı yapay zekâya yapıştırır. Paylaşım menüsü varsa oradan da gönderilebilir.
 */
/** `cezali`: oyunun çeşidi biliniyorsa (oyun ekranından açıldıysa) metne kendiliğinden yazılır. */
function AskBox({ idPrefix = 'ask', cezali }) {
  const [question, setQuestion] = useState('')
  const [copied, setCopied] = useState(false)
  const fallbackRef = useRef(null)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const text = askPrompt({ origin: window.location.origin, question, cezali })

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // Pano izni yoksa: gizli alandaki metni seçip eski yolla kopyala.
      const area = fallbackRef.current
      if (!area) return
      area.value = text
      area.select()
      try {
        if (!document.execCommand('copy')) return
      } catch {
        return
      }
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 4000)
  }

  const share = async () => {
    try {
      await navigator.share({ text })
    } catch {
      // Kullanıcı vazgeçti ya da paylaşım açılamadı.
    }
  }

  return (
    <div className="ask-box">
      <label className="field-label" htmlFor={`${idPrefix}-question`}>
        Sorun
      </label>
      <textarea
        id={`${idPrefix}-question`}
        className="input ask-question"
        rows={3}
        value={question}
        maxLength={600}
        placeholder="Örn. Eşim bitti, benim aldığım ceza yazılır mı?"
        onChange={(e) => setQuestion(e.target.value)}
      />
      <div className={canShare ? 'action-pair' : undefined}>
        <button type="button" className={canShare ? 'btn btn-block' : 'btn btn-primary btn-block'} onClick={copy}>
          Metni kopyala
        </button>
        {canShare && (
          <button type="button" className="btn btn-primary btn-block" onClick={share}>
            Paylaş…
          </button>
        )}
      </div>
      <p className="note" role="status" aria-live="polite">
        {copied
          ? 'Kopyalandı. Kullandığın yapay zekâyı aç ve yapıştır.'
          : 'Kopyalanan metinde sorun ve kural defterinin tamamı olur.'}
      </p>
      <textarea ref={fallbackRef} className="sr-only" tabIndex={-1} aria-hidden="true" readOnly defaultValue="" />
    </div>
  )
}

export default AskBox
