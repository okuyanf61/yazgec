import React, { useMemo, useRef, useState } from 'react'
import Wordmark from './Wordmark'
import ThemeToggle from './ThemeToggle'
import { validateSetup } from '../lib/scoring.js'
import { NAME_MAX, PAIRINGS, PLAYER_COUNT, loadPrefs } from '../lib/session.js'
import { RULES_PATH } from '../lib/rules.js'
import { APP_VERSION, RELEASES_URL } from '../lib/version.js'

const PAIRING_NOTES = ['karşılıklı oturanlar', 'yan yana oturanlar', 'yan yana oturanlar']

function initialState() {
  const prefs = loadPrefs(window.localStorage) || {}
  const savedPairing = PAIRINGS.findIndex(
    (teamOf) => JSON.stringify(teamOf) === JSON.stringify(prefs.teamOf),
  )
  return {
    mode: prefs.mode === 'team' ? 'team' : 'single',
    names: Array.from({ length: PLAYER_COUNT }, (_, i) => prefs.names?.[i] || ''),
    pairing: savedPairing >= 0 ? savedPairing : 0,
    handsPerParti: clamp(prefs.handsPerParti ?? 9, 1, 30),
    cezasiz: prefs.cezasiz === true,
  }
}

function clamp(n, min, max) {
  const v = Number.isInteger(n) ? n : min
  return Math.min(max, Math.max(min, v))
}

function Stepper({ id, label, value, min, max, onChange }) {
  return (
    <div className="stepper-field">
      <span id={`${id}-label`} className="field-label">
        {label}
      </span>
      <div className="stepper" role="group" aria-labelledby={`${id}-label`}>
        <button
          type="button"
          className="btn btn-square"
          aria-label={`${label}: azalt`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <output className="stepper-value" aria-live="polite">
          {value}
        </output>
        <button
          type="button"
          className="btn btn-square"
          aria-label={`${label}: artır`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </div>
    </div>
  )
}

function Setup({ onStart, onOpenHistory = null, onOpenRules = null }) {
  const [state, setState] = useState(initialState)
  const [submitted, setSubmitted] = useState(false)
  const inputRefs = useRef([])
  const { mode, names, pairing, handsPerParti, cezasiz } = state
  const set = (patch) => setState((s) => ({ ...s, ...patch }))
  const teamOf = PAIRINGS[pairing]

  const validation = useMemo(() => validateSetup({ mode, names, teamOf }), [mode, names, teamOf])
  const errors = submitted ? validation.errors : { names: {}, teams: null }

  const setName = (i, value) => {
    const next = [...names]
    next[i] = value.slice(0, NAME_MAX)
    set({ names: next })
  }

  const submit = () => {
    setSubmitted(true)
    if (!validation.ok) {
      const firstBad = Object.keys(validation.errors.names)[0]
      if (firstBad !== undefined) inputRefs.current[Number(firstBad)]?.focus()
      return
    }
    onStart({
      mode,
      names: names.map((n) => n.trim()),
      teamOf: mode === 'team' ? teamOf : null,
      handsPerParti,
      cezasiz,
    })
  }

  const onNameKey = (e, i) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (i < PLAYER_COUNT - 1) inputRefs.current[i + 1]?.focus()
    else submit()
  }

  const shown = (i) => names[i].trim() || `${i + 1}. oyuncu`
  const pairsOf = (assignment) =>
    [0, 1].map((t) => [0, 1, 2, 3].filter((i) => assignment[i] === t).map(shown))

  return (
    <main className="page setup">
      <header className="top">
        <Wordmark />
        <div className="top-actions">
          {onOpenHistory && (
            <button type="button" className="link-btn" onClick={onOpenHistory}>
              Geçmiş
            </button>
          )}
          {onOpenRules && (
            <a
              className="link-btn"
              href={RULES_PATH}
              onClick={(e) => {
                e.preventDefault()
                onOpenRules()
              }}
            >
              Kurallar
            </a>
          )}
          <ThemeToggle />
        </div>
      </header>
      <p className="lead-text">101 okey için yazboz. Dört oyuncuyu yaz, başla.</p>

      <form
        className="card"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="segmented" role="group" aria-label="Oyun türü">
          <button
            type="button"
            className={mode === 'single' ? 'seg active' : 'seg'}
            aria-pressed={mode === 'single'}
            onClick={() => set({ mode: 'single' })}
          >
            Tekli
          </button>
          <button
            type="button"
            className={mode === 'team' ? 'seg active' : 'seg'}
            aria-pressed={mode === 'team'}
            onClick={() => set({ mode: 'team' })}
          >
            Eşli
          </button>
        </div>

        <fieldset className="field names">
          <legend className="field-label">Oyuncular (oturma sırasıyla)</legend>
          {names.map((name, i) => {
            const error = errors.names[i]
            return (
              <div key={i} className="name-row">
                <div className="name-line">
                  <label htmlFor={`name-${i}`} className="name-index">
                    {i + 1}.<span className="sr-only"> oyuncunun adı</span>
                  </label>
                  {mode === 'team' && <span className={`team-dot team-${teamOf[i]}`} aria-hidden="true" />}
                  <input
                    id={`name-${i}`}
                    ref={(el) => (inputRefs.current[i] = el)}
                    type="text"
                    className={error ? 'input invalid' : 'input'}
                    value={name}
                    maxLength={NAME_MAX}
                    autoComplete="off"
                    autoCapitalize="words"
                    enterKeyHint={i < PLAYER_COUNT - 1 ? 'next' : 'go'}
                    placeholder="İsim"
                    aria-invalid={error ? 'true' : undefined}
                    aria-describedby={error ? `name-${i}-error` : undefined}
                    onChange={(e) => setName(i, e.target.value)}
                    onKeyDown={(e) => onNameKey(e, i)}
                  />
                </div>
                {error && (
                  <p id={`name-${i}-error`} className="error" role="alert">
                    {error}
                  </p>
                )}
              </div>
            )
          })}
        </fieldset>

        {mode === 'team' && (
          <fieldset className="field">
            <legend className="field-label">Kim kiminle eş?</legend>
            <div className="pairings">
              {PAIRINGS.map((assignment, index) => {
                const pairs = pairsOf(assignment)
                const text = pairs.map((p) => p.join(' & ')).join(', ')
                return (
                  <button
                    key={index}
                    type="button"
                    className={pairing === index ? 'pairing active' : 'pairing'}
                    aria-pressed={pairing === index}
                    aria-label={`${text} (${PAIRING_NOTES[index]})`}
                    onClick={() => set({ pairing: index })}
                  >
                    <span className="pairing-pairs">
                      {pairs.map((p, t) => (
                        <span key={t} className="pairing-pair">
                          <span className={`team-dot team-${t}`} aria-hidden="true" />
                          {p[0]} <span className="amp">&amp;</span> {p[1]}
                        </span>
                      ))}
                    </span>
                    <span className="pairing-note">{PAIRING_NOTES[index]}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        )}

        <fieldset className="field">
          <legend className="field-label">Cezalı mı, cezasız mı?</legend>
          <div className="segmented" role="group" aria-label="Oyun çeşidi">
            <button
              type="button"
              className={!cezasiz ? 'seg active' : 'seg'}
              aria-pressed={!cezasiz}
              onClick={() => set({ cezasiz: false })}
            >
              Cezalı
            </button>
            <button
              type="button"
              className={cezasiz ? 'seg active' : 'seg'}
              aria-pressed={cezasiz}
              onClick={() => set({ cezasiz: true })}
            >
              Cezasız
            </button>
          </div>
          <p className="hint variant-hint">
            {cezasiz
              ? 'Cezasız: okeyin alınması, atılan taşla açılma ve çiftten 101 üstü kalma cezaları yazılmaz.'
              : 'Cezalı: çiftten açıp elinde 101 ve üstü kalana 101 cezayı uygulama kendisi yazar.'}
          </p>
        </fieldset>

        <div className="stepper-row">
          <Stepper
            id="el"
            label="Partide el sayısı"
            value={handsPerParti}
            min={1}
            max={30}
            onChange={(v) => set({ handsPerParti: v })}
          />
        </div>
        <p className="hint">
          Kaç parti oynanacağına baştan karar vermek gerekmez: her parti bitince devam eder ya da
          oturumu bitirirsin. Partiye sonradan el eklenebilir.
        </p>

        <button type="submit" className="btn btn-primary btn-block">
          Oyunu başlat
        </button>
      </form>
      <p className="app-version">
        <a href={RELEASES_URL} target="_blank" rel="noopener">
          Yazgeç {APP_VERSION}
        </a>
      </p>
    </main>
  )
}

export default Setup
