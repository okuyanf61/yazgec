import React, { useEffect, useRef, useState } from 'react'
import { THEME_CHOICES, setThemeChoice, systemTheme, themeChoice, watchSystemTheme } from '../lib/theme.js'

const ICONS = {
  light: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7" />
    </g>
  ),
  dark: (
    <path
      d="M20.2 14.6A8.6 8.6 0 0 1 9.4 3.8a8.6 8.6 0 1 0 10.8 10.8Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  ),
  // Cihaz: yarısı dolu daire (açık ile koyu arasında, cihaza göre).
  system: (
    <g>
      <circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 3.4a8.6 8.6 0 0 1 0 17.2Z" fill="currentColor" />
    </g>
  ),
}

const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
    {ICONS[name]}
  </svg>
)

/** Sağ üstteki tema düğmesi: geçerli seçimi gösterir, dokununca üç seçenekli küçük menü açar. */
function ThemeToggle() {
  const [choice, setChoice] = useState(() => themeChoice(window.localStorage))
  const [open, setOpen] = useState(false)
  const [, refresh] = useState(0)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)

  // Cihazın ayarı değişince ("Cihaz" seçiliyken) tarayıcı çubuğu ve menüdeki açıklama uysun.
  useEffect(() => watchSystemTheme(window.localStorage, () => refresh((n) => n + 1)), [])

  useEffect(() => {
    if (!open) return undefined
    const onPointer = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pick = (value) => {
    setThemeChoice(window.localStorage, value)
    setChoice(value)
    setOpen(false)
    buttonRef.current?.focus()
  }

  const current = THEME_CHOICES.find((c) => c.value === choice)

  return (
    <div className="theme-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="icon-btn"
        aria-label={`Tema: ${current.label}. Değiştir`}
        aria-haspopup="true"
        aria-expanded={open}
        title={`Tema: ${current.label}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name={choice} />
      </button>
      {open && (
        <div className="theme-options" role="group" aria-label="Tema">
          {THEME_CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              className={c.value === choice ? 'theme-option active' : 'theme-option'}
              aria-pressed={c.value === choice}
              onClick={() => pick(c.value)}
            >
              <Icon name={c.value} />
              <span>{c.label}</span>
              {c.value === 'system' && (
                <span className="muted theme-hint">şu an {systemTheme() === 'dark' ? 'koyu' : 'açık'}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default ThemeToggle
