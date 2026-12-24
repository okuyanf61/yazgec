import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ACAMADI,
  BITTI,
  CEZA_ADET_MAX,
  CEZA_ADIM,
  CEZA_TUTARLARI,
  CIFTE_BITTI,
  CIFT_CEZA_ADI,
  EL_MODELI,
  ciftCezaApplies,
  OZEL_BITISLER,
  REKOR,
  entryOf,
  finisherPartner,
  handKatsayi,
  handParts,
  isKatsayili,
  sameDraft,
  validateHand,
} from '../lib/scoring.js'
import { holdReload } from '../lib/update.js'
import { usePanel } from '../lib/panel.js'

const fmt = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n))

function initialDraft(players, hand) {
  const draft = {}
  for (const p of players) {
    if (hand) {
      const e = entryOf(hand, p.id)
      // Eski ellerde çifte bitiş −202 olarak yazılıydı: bitti + çifte olarak açılır.
      const legacyCifte = e.kalan === CIFTE_BITTI
      draft[p.id] = {
        kalan: String(legacyCifte ? BITTI : e.kalan),
        cezalar: [...e.cezalar],
        rekor: e.rekor,
        cift: !!e.cift || legacyCifte,
        okey: !!e.okey,
        elden: !!e.elden,
        // Kayıtlı elde ceza koşulu var ama ceza yazılmamışsa (kaldırılmış ya da bu kuraldan önce
        // girilmiş): düzeltirken kendiliğinden eklenmez, toplam sessizce değişmez.
        ciftCezaYok: !e.ciftCeza && ciftCezaApplies({ kalan: e.kalan, cift: e.cift }),
        // Kayıtlı çift cezası, oyun sonradan cezasıza çevrilmiş olsa da düzeltirken durur.
        ciftCezaKayitli: !!e.ciftCeza,
      }
    } else {
      draft[p.id] = { kalan: '', cezalar: [], rekor: false, cift: false, okey: false, elden: false, ciftCezaYok: false }
    }
  }
  return draft
}

const digits = (v) => v.replace(/[^\d]/g, '').slice(0, 4)

function HandSheet({ title, players, teams, teamIndexOf, hand, cezali = true, onSave, onCancel }) {
  const initial = useRef(null)
  if (initial.current === null) initial.current = initialDraft(players, hand)
  const [draft, setDraft] = useState(initial.current)
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const [confirmNoFinisher, setConfirmNoFinisher] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  // Escape el girişini kapatmaz: yarım yazılmış el yanlışlıkla silinmesin.
  const headingRef = usePanel(onCancel, { lockScroll: true, escape: false })
  const kalanRefs = useRef({})

  // Yeni yayın gelirse sayfa, yarım kalan giriş kapanmadan yenilenmesin.
  useEffect(() => holdReload(), [])

  const validation = useMemo(
    () => validateHand(draft, players, teams, { cezali }),
    [draft, players, teams, cezali],
  )
  // Eşli oyunda bitenin eşine elde kalan yazılmaz; ceza ve rekoru yine girilir.
  const zeroId = finisherPartner(draft, players, teams)

  // Taslaktan geçici bir el: canlı hesap, kaydedilecek elle aynı fonksiyondan gelir.
  const preview = useMemo(() => ({ m: EL_MODELI, entries: validation.entries }), [validation.entries])
  const katsayi = handKatsayi(preview)

  const patch = (id, change) => {
    setDraft((d) => ({ ...d, [id]: { ...d[id], ...change } }))
    setConfirmEmpty(false)
    setConfirmNoFinisher(false)
  }

  // Elden bitiş: kimse açmamış demektir. Öbür oyunculara "Açamadı" yazılır (bitenin eşi hariç: ona 0).
  const toggleElden = (id) => {
    const on = !draft[id].elden
    setDraft((d) => {
      // Çifte bitiş ile elden bitiş birlikte olamaz: biri seçilince öbürü kalkar.
      const next = { ...d, [id]: { ...d[id], elden: on, cift: on ? false : d[id].cift } }
      if (on) {
        for (const p of players) {
          if (p.id !== id) next[p.id] = { ...d[p.id], kalan: String(ACAMADI), cift: false }
        }
      }
      return next
    })
    setConfirmEmpty(false)
    setConfirmNoFinisher(false)
  }

  const addCeza = (id, amount) => patch(id, { cezalar: [...draft[id].cezalar, amount] })
  const removeCeza = (id, index) =>
    patch(id, { cezalar: draft[id].cezalar.filter((_, i) => i !== index) })

  const save = () => {
    // Düzeltme açılıp hiçbir şey değiştirilmediyse el olduğu gibi kalır: eski biçimli bir elin
    // puanı, yalnızca açıp kaydedildi diye yeni kurallarla yeniden hesaplanmaz.
    if (hand && sameDraft(draft, initial.current)) {
      onCancel()
      return
    }
    if (validation.errors.length) {
      setShowErrors(true)
      return
    }
    if (validation.emptyIds.length && !confirmEmpty) {
      setConfirmEmpty(true)
      return
    }
    // Biten yoksa (deste bitti) el yine kaydedilir, ama yanlışlıkla olmasın diye bir kez sorulur.
    if (validation.noFinisher && !confirmNoFinisher) {
      setConfirmNoFinisher(true)
      return
    }
    onSave(validation.entries)
  }

  const onKalanKey = (e, index) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const next = players.slice(index + 1).find((p) => p.id !== zeroId)
    if (next) kalanRefs.current[next.id]?.focus()
    else e.target.blur()
  }

  const emptyNames = validation.emptyIds.map((id) => players.find((p) => p.id === id).name)

  return (
    <div className="sheet" role="dialog" aria-labelledby="sheet-title">
      <header className="sheet-head">
        <h2 id="sheet-title" tabIndex={-1} ref={headingRef}>
          {title}
        </h2>
        <button type="button" className="link-btn" onClick={onCancel}>
          Vazgeç
        </button>
      </header>

      <div className="sheet-body">
        {hand && !isKatsayili(hand) && (
          <p className="warning legacy-note">
            Bu el eski biçimde kayıtlı. Kaydedersen özel bitiş ve çiftten açma katlarını uygulama hesaplar;
            puanları elle katladıysan katlanmamış halini yaz.
          </p>
        )}
        {players.map((p, index) => {
          const d = draft[p.id]
          const team = teamIndexOf?.[p.id]
          const zeroed = p.id === zeroId
          const parts = handParts(preview, p.id, teams)
          const net = parts.toplam
          const finished = !zeroed && d.kalan === String(BITTI)
          // 202, "Çiftten açtı" işaretli değilse açamadı demektir. Çiftten açıp elinde tam 202 kalan
          // oyuncu açmıştır: önce 202 yazılır (ya da "Açamadı"ya basılır), sonra "Çiftten açtı" işaretlenir.
          const is202 = !zeroed && d.kalan === String(ACAMADI)
          const unopened = is202 && !d.cift
          // Hesap açık yazılır: "30 × 2 × 2 + 101". Tek kalem varsa yalnızca sonuç görünür.
          const terms = [fmt(parts.taban), ...parts.carpanlar.map((c) => `× ${c.kat}`)]
          for (const c of parts.cezalar) terms.push(`+ ${c}`)
          if (parts.ciftCeza) terms.push(`+ ${parts.ciftCeza}`)
          if (parts.rekor) terms.push(`− ${REKOR}`)
          const calc = terms.length > 1 ? terms.join(' ') : null
          return (
            <section key={p.id} className="block" aria-label={p.name}>
              <div className="block-head">
                <h3 className="block-name">
                  {team !== undefined && (
                    <span className={`team-dot team-${team}`} aria-hidden="true" />
                  )}
                  <span>{p.name}</span>
                </h3>
                <span className="net-line" aria-label={`${p.name}: bu elden ${calc ? `${calc} = ` : ''}${fmt(net)}`}>
                  {calc && <span className="net-calc">{calc}</span>}
                  <span className={net < 0 ? 'net neg' : 'net'}>= {fmt(net)}</span>
                </span>
              </div>

              <div className="entry-row">
                <input
                  ref={(el) => (kalanRefs.current[p.id] = el)}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint={index < players.length - 1 ? 'next' : 'done'}
                  autoComplete="off"
                  className="input num"
                  placeholder="Kalan"
                  aria-label={`${p.name}: elde kalan puan${zeroed ? ' (eşi bitti, 0 yazılır)' : ''}`}
                  disabled={zeroed}
                  value={zeroed ? '0' : d.kalan.replace('-', '−')}
                  onChange={(e) => patch(p.id, { kalan: digits(e.target.value) })}
                  onKeyDown={(e) => onKalanKey(e, index)}
                />
                <button
                  type="button"
                  className={finished ? 'toggle active' : 'toggle'}
                  aria-pressed={finished}
                  aria-label={`${p.name}: Bitti`}
                  disabled={zeroed}
                  onClick={() => patch(p.id, finished ? { kalan: '', okey: false, elden: false } : { kalan: String(BITTI) })}
                >
                  Bitti
                </button>
                <button
                  type="button"
                  className={unopened ? 'toggle active' : 'toggle'}
                  aria-pressed={unopened}
                  aria-label={`${p.name}: Açamadı`}
                  disabled={zeroed}
                  onClick={() => patch(p.id, { kalan: unopened ? '' : String(ACAMADI), cift: false, okey: false, elden: false })}
                >
                  Açamadı
                </button>
                {!finished && (
                  <button
                    type="button"
                    className={d.cift && !zeroed ? 'toggle active' : 'toggle'}
                    aria-pressed={!!d.cift && !zeroed}
                    aria-label={`${p.name}: çiftten açtı (elde kalan iki katı yazılır)`}
                    disabled={zeroed}
                    onClick={() => patch(p.id, { cift: !d.cift, ciftCezaYok: false })}
                  >
                    Çiftten açtı
                  </button>
                )}
              </div>
              {finished && (
                <div className="entry-row" role="group" aria-label={`${p.name}: özel bitiş`}>
                  {OZEL_BITISLER.map((b) => (
                    <button
                      key={b.key}
                      type="button"
                      className={d[b.key] ? 'toggle active' : 'toggle'}
                      aria-pressed={!!d[b.key]}
                      aria-label={`${p.name}: ${b.label}`}
                      onClick={() =>
                        b.key === 'elden'
                          ? toggleElden(p.id)
                          : b.key === 'cift'
                            ? patch(p.id, d.cift ? { cift: false } : { cift: true, elden: false })
                            : patch(p.id, { [b.key]: !d[b.key] })
                      }
                    >
                      {b.short}
                    </button>
                  ))}
                </div>
              )}
              {finished && katsayi > 1 && (
                <p className="note">Özel bitiş: bu elde herkesin elde kalanı {katsayi} katı yazılır. Ceza ve rekor katlanmaz.</p>
              )}
              {zeroed && <p className="note">Eşi bitti: elde kalan 0 yazılır.</p>}
              {is202 && d.cift && (
                <p className="note">Çiftten açtı ve elinde 202 kaldı. Hiç açamadıysa “Açamadı”ya bas.</p>
              )}

              <div className="entry-row">
                <button
                  type="button"
                  className={d.rekor ? 'toggle active' : 'toggle'}
                  aria-pressed={d.rekor}
                  aria-label={`${p.name}: Rekor`}
                  onClick={() => patch(p.id, { rekor: !d.rekor })}
                >
                  Rekor
                </button>
                <button
                  type="button"
                  className="toggle pen"
                  aria-label={`${p.name}: ${CEZA_ADIM} ceza ekle`}
                  onClick={() => addCeza(p.id, CEZA_ADIM)}
                  disabled={d.cezalar.length >= CEZA_ADET_MAX}
                >
                  +{CEZA_ADIM} ceza
                </button>
                <select
                  className="toggle pen select"
                  aria-label={`${p.name}: başka tutarda ceza ekle`}
                  value=""
                  onChange={(e) => e.target.value && addCeza(p.id, Number(e.target.value))}
                  disabled={d.cezalar.length >= CEZA_ADET_MAX}
                >
                  <option value="">Başka ceza…</option>
                  {CEZA_TUTARLARI.map((n) => (
                    <option key={n} value={n}>
                      +{n}
                    </option>
                  ))}
                </select>
              </div>

              {(d.cezalar.length > 0 || parts.ciftCeza > 0) && (
                <ul className="ceza-list" aria-label={`${p.name}: cezalar`}>
                  {parts.ciftCeza > 0 && (
                    <li>
                      {/* Cezalı oyunda kendiliğinden gelir; masa saymıyorsa kaldırılır ve bu elde geri gelmez. */}
                      <button
                        type="button"
                        className="ceza-chip"
                        aria-label={`${p.name}: ${CIFT_CEZA_ADI} cezasını kaldır`}
                        onClick={() => patch(p.id, { ciftCezaYok: true })}
                      >
                        {CIFT_CEZA_ADI} +{parts.ciftCeza} <span aria-hidden="true">✕</span>
                      </button>
                    </li>
                  )}
                  {d.cezalar.map((c, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        className="ceza-chip"
                        aria-label={`${p.name}: ${c} cezayı sil`}
                        onClick={() => removeCeza(p.id, i)}
                      >
                        Ceza +{c} <span aria-hidden="true">✕</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      <footer className="sheet-foot">
        {showErrors && validation.errors.length > 0 && (
          <div className="error" role="alert">
            {validation.errors.map((msg) => (
              <p key={msg}>{msg}</p>
            ))}
          </div>
        )}
        {confirmEmpty && validation.errors.length === 0 && (
          <p className="warning" role="alert">
            {emptyNames.join(', ')} için puan boş. Kaydedersen 0 yazılır.
          </p>
        )}
        {confirmNoFinisher && validation.errors.length === 0 && (
          <p className="warning" role="alert">
            Bu elde biten yok. Deste bittiyse doğru: herkese elinde kalan yazılır.
          </p>
        )}
        <button type="button" className="btn btn-primary btn-block" onClick={save}>
          {validation.errors.length > 0
            ? 'Eli kaydet'
            : confirmNoFinisher
              ? 'Biten yok, eli kaydet'
              : confirmEmpty
                ? 'Boşları 0 say ve kaydet'
                : 'Eli kaydet'}
        </button>
      </footer>
    </div>
  )
}

export default HandSheet
