// Paylaşım linkinin (/oyun/<kimlik>) mesajlaşma uygulamalarındaki önizlemesi.
// Ana sayfanın HTML'indeki başlık ve açıklama etiketleri o oyunun adları ve skoruyla değiştirilir.
// Bu sayfalar arama motorlarına kapalıdır (noindex).

import { describeSession } from '../src/lib/history.js'
import { sides } from '../src/lib/scoring.js'
import { tryCleanSession } from '../src/lib/wire.js'
import { SITE_NAME } from '../src/lib/site.js'

const SITE = SITE_NAME
const fmt = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n))

const attr = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Oyunun önizleme başlığı ve açıklaması; oturum okunamıyorsa null. */
export function gamePreview(rawSession) {
  const session = typeof rawSession === 'string' ? safeParse(rawSession) : rawSession
  const clean = session && tryCleanSession(session)
  if (!clean) return null
  const d = describeSession(clean)
  const scores = d.rows.map((row) => `${row.name} ${fmt(row.total)}`).join(', ')
  const champs = d.rows.filter((row) => row.champion).map((row) => row.name)
  let title
  if (!d.done) title = `Canlı skor: ${sides(clean).map((side) => side.name).join(', ')}`
  else if (d.tie) title = `Berabere: ${champs.join(' ve ')}`
  else title = `Şampiyon: ${champs[0]}`
  const partis = d.partiCount > 1 ? `${d.partiCount} parti, ` : ''
  const state = d.done ? 'Oyun bitti' : d.handCount ? `${partis}${d.handCount} el oynandı` : 'Oyun yeni başladı'
  return {
    title: `${title} · ${SITE}`,
    description: d.handCount ? `${scores}. ${state}. Düşük puan kazanır.` : `${state}. Skor girildikçe burada görünür.`,
  }
}

function safeParse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export const GENERIC_PREVIEW = {
  title: `Canlı skor · ${SITE}`,
  description: '101 okey oyununun skor tablosu. Skor girildikçe kendiliğinden güncellenir.',
}

const setContent = (html, selector, value) =>
  html.replace(new RegExp(`(<meta ${selector} content=")[^"]*(")`), (_, a, b) => `${a}${attr(value)}${b}`)

/** HTML'in başlık etiketlerini verilen önizlemeyle değiştirir ve sayfayı aramaya kapatır. */
export function applyPreview(html, { title, description, url }) {
  let out = html.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(title)}</title>`)
  out = setContent(out, 'name="description"', description)
  out = setContent(out, 'property="og:title"', title)
  out = setContent(out, 'property="og:description"', description)
  out = setContent(out, 'property="og:url"', url)
  return out.replace(/<link rel="canonical"[^>]*>/, () => '<meta name="robots" content="noindex" />')
}
