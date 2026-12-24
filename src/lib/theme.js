// Tema: Açık, Koyu ya da Cihaz. "Cihaz" telefonun ya da bilgisayarın ayarını izler ve varsayılandır.
// Elle seçilen tema saklanır; "Cihaz" seçiliyken hiçbir şey saklanmaz (kayıt silinir).

export const THEME_KEY = 'yazgec.theme'
const BG = { light: '#F6F5EF', dark: '#14161A' }

export const THEME_CHOICES = [
  { value: 'light', label: 'Açık' },
  { value: 'dark', label: 'Koyu' },
  { value: 'system', label: 'Cihaz' },
]

/** Elle seçilmiş tema ('light' | 'dark'); seçilmediyse null. */
export function storedTheme(storage) {
  try {
    const t = storage.getItem(THEME_KEY)
    return t === 'light' || t === 'dark' ? t : null
  } catch {
    return null
  }
}

/** Kullanıcının seçimi: 'light' | 'dark' | 'system'. */
export const themeChoice = (storage) => storedTheme(storage) || 'system'

export function systemTheme() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Temayı sayfaya uygular; null ise cihazın ayarı geçerlidir (CSS kendisi izler). */
export function applyTheme(theme) {
  const root = document.documentElement
  if (theme) root.dataset.theme = theme
  else delete root.dataset.theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = BG[theme || systemTheme()]
}

/** Seçimi saklar ve uygular. */
export function setThemeChoice(storage, choice) {
  const theme = choice === 'light' || choice === 'dark' ? choice : null
  try {
    if (theme) storage.setItem(THEME_KEY, theme)
    else storage.removeItem(THEME_KEY)
  } catch {
    // Depolama kapalıysa seçim yalnızca bu sayfa açıkken geçerli olur.
  }
  applyTheme(theme)
}

/**
 * "Cihaz" seçiliyken cihazın ayarı değişince tarayıcı çubuğunun rengi de uysun.
 * (Sayfanın renkleri CSS ile kendiliğinden değişir.) `onChange` ekranı tazelemek içindir.
 */
export function watchSystemTheme(storage, onChange = () => {}) {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!mq) return () => {}
  const listener = () => {
    if (!storedTheme(storage)) applyTheme(null)
    onChange()
  }
  mq.addEventListener('change', listener)
  return () => mq.removeEventListener('change', listener)
}
