import React, { useEffect, useRef, useState } from 'react'
import { SITE_NAME } from '../lib/site.js'
import { resultText } from '../lib/history.js'
import { usePanel } from '../lib/panel.js'
import { canvasToFile, drawResult, resultFileName, resultModel } from '../lib/resultImage.js'

const STATUS = {
  synced: 'Yayında. Linki açanlar güncel skoru görüyor.',
  sending: 'Sunucuya gönderiliyor…',
  waiting:
    'Sunucuya ulaşılamadı. Oyun bu cihazda kayıtlı; bağlantı gelince kendiliğinden gönderilecek ve link o zaman güncellenecek.',
  off: 'Paylaşım şu an kapalı. Skor tutmaya devam edebilirsin; link sunucu açılınca çalışır.',
  rejected: 'Bu link bu cihazdan güncellenemiyor.',
  invalid: 'Sunucu son değişikliği kabul etmedi. Bir sonraki değişiklikte yeniden denenecek.',
  too_big:
    'Oyun link için fazla uzadı; link son gönderilen skorda kaldı. Skor bu cihazda eksiksiz tutuluyor. Sonucu resim olarak paylaşabilirsin.',
}

/** Paylaşım linki: kopyala ya da telefonun paylaşım menüsünü aç. */
function SharePanel({ session, share, done, image = null, onClose }) {
  const headingRef = usePanel(onClose)
  const inputRef = useRef(null)
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const { url, status } = share

  // Sonucun resmi: bu cihazda çizilir. `image` yoksa (henüz biten parti yok) bu bölüm görünmez.
  const canvasRef = useRef(null)
  const [imageNote, setImageNote] = useState('')
  const [preview, setPreview] = useState(null)
  const partiIndex = image ? image.partiIndex : null
  const hasImage = !!image
  useEffect(() => {
    if (!hasImage) return
    const canvas = canvasRef.current || (canvasRef.current = document.createElement('canvas'))
    drawResult(canvas, resultModel(session, { partiIndex, host: window.location.host }))
    setPreview(canvas.toDataURL('image/png'))
    setImageNote('')
  }, [hasImage, partiIndex, session])

  const download = (file) => {
    const href = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = href
    a.download = file.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(href), 5000)
    setImageNote('Resim indirildi.')
  }

  const shareImage = async () => {
    let file
    try {
      file = await canvasToFile(canvasRef.current, resultFileName(session, partiIndex))
    } catch {
      setImageNote('Resim üretilemedi.')
      return
    }
    // Dosya paylaşabilen cihazda paylaşım menüsü; paylaşamayanda indirme.
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: SITE_NAME })
      } catch (e) {
        if (e && e.name !== 'AbortError') download(file)
      }
      return
    }
    download(file)
  }


  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // Pano izni yoksa: adresi seç, kullanıcı elle kopyalayabilir.
      inputRef.current?.focus()
      inputRef.current?.select()
      try {
        if (!document.execCommand('copy')) return
      } catch {
        return
      }
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2500)
  }

  const nativeShare = async () => {
    try {
      await navigator.share({ title: SITE_NAME, text: resultText(session), url })
    } catch {
      // Kullanıcı vazgeçti ya da paylaşım açılamadı: link ekranda duruyor.
    }
  }

  return (
    <div className="sheet" role="dialog" aria-labelledby="share-title">
      <header className="sheet-head">
        <h2 id="share-title" tabIndex={-1} ref={headingRef}>
          {done ? 'Sonucu paylaş' : 'Canlı skoru paylaş'}
        </h2>
        <button type="button" className="link-btn" onClick={onClose}>
          Kapat
        </button>
      </header>

      <div className="sheet-body share-body">
        <p>
          Linki açan herkes skor tablosunu, el ayrıntılarını ve analizi görür; hiçbir şeyi değiştiremez.{' '}
          {done
            ? 'Oyun bitti: link sonuç sayfasıdır.'
            : 'Oyun sürerken ekranları kendiliğinden güncellenir; oyun bitince aynı link sonuç sayfası olur.'}{' '}
          Link, son değişiklikten sonra 30 gün açık kalır; oyun bu cihazda durur ve buradan yeniden paylaşılabilir.
        </p>

        <label className="field-label" htmlFor="share-url">
          Link
        </label>
        <input
          id="share-url"
          ref={inputRef}
          className="input share-url"
          type="text"
          readOnly
          value={url || ''}
          onFocus={(e) => e.target.select()}
        />

        {status && (
          <p className={`sync-line sync-line-${status}`} role="status">
            <span className={`sync-dot sync-${status}`} aria-hidden="true" />
            <span>{STATUS[status]}</span>
          </p>
        )}
        <p className="note" role="status" aria-live="polite">
          {copied ? 'Link kopyalandı.' : '\u00a0'}
        </p>

        {image && (
          <section className="share-image" aria-labelledby="share-image-title">
            <h3 id="share-image-title" className="field-label">
              Resim olarak
            </h3>
            <p className="note">Skor tablosunun resmi. Link gerekmez; resmi açan sonucu görür.</p>
            {preview && <img className="share-preview" src={preview} alt={`Sonuç resmi: ${resultText(session)}`} />}
            <button type="button" className="btn btn-block" onClick={shareImage}>
              Resmi paylaş ya da indir
            </button>
            <p className="note" role="status" aria-live="polite">
              {imageNote || '\u00a0'}
            </p>
          </section>
        )}
      </div>

      <footer className="sheet-foot">
        {canShare ? (
          <div className="action-pair">
            <button type="button" className="btn btn-block" onClick={copy} disabled={!url}>
              Linki kopyala
            </button>
            <button type="button" className="btn btn-primary btn-block" onClick={nativeShare} disabled={!url}>
              Paylaş…
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-primary btn-block" onClick={copy} disabled={!url}>
            Linki kopyala
          </button>
        )}
      </footer>
    </div>
  )
}

export default SharePanel
