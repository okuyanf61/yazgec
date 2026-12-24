// Bu cihazda tutulan oyun geçmişi. Hesap ya da sunucu gerektirmez; localStorage'da durur.
//
// history = [{ session, updatedAt }]  (en yeni başta)
// En az bir eli olan her oturum, değiştikçe buraya yazılır; "Yeni oyun" denince silinmez.

import { cezaCount, entryOf, handScore, sessionResult } from './scoring.js'
import { SITE_NAME } from './site.js'
import { tryCleanSession } from './wire.js'

export const HISTORY_KEY = 'yazgec.history'
export const HISTORY_MAX = 60

export const handCount = (session) => session.partis.reduce((n, p) => n + p.hands.length, 0)

export function loadHistory(storage) {
  try {
    const raw = JSON.parse(storage.getItem(HISTORY_KEY) || 'null')
    if (!Array.isArray(raw)) return []
    return raw
      .map((item) => {
        const session = tryCleanSession(item?.session)
        return session ? { session, updatedAt: Number(item.updatedAt) || 0 } : null
      })
      .filter(Boolean)
  } catch {
    return []
  }
}

export function saveHistory(storage, history) {
  try {
    storage.setItem(HISTORY_KEY, JSON.stringify(history))
  } catch {
    // Depolama dolu ya da kapalı: geçmiş bu kez yazılamaz, oyun etkilenmez.
  }
}

/**
 * Oturumu geçmişe yazar ya da günceller. Eli olmayan oturum geçmişe girmez.
 * Liste oyunun başlama zamanına göre sıralı kalır; sınır aşılırsa en eskiler düşer.
 */
export function upsertHistory(history, session, now = Date.now()) {
  const rest = history.filter((h) => h.session.id !== session.id)
  if (handCount(session) === 0) return rest
  return [{ session, updatedAt: now }, ...rest]
    .sort((a, b) => Date.parse(b.session.createdAt) - Date.parse(a.session.createdAt))
    .slice(0, HISTORY_MAX)
}

export const removeFromHistory = (history, sessionId) =>
  history.filter((h) => h.session.id !== sessionId)

/** Liste satırı için özet: taraflar, alınan partiler, toplamlar ve sonuç. */
export function describeSession(session) {
  const r = sessionResult(session)
  const rows = r.standings.map((s) => ({
    id: s.id,
    name: r.sides.find((x) => x.id === s.id).name,
    partiWins: s.partiWins,
    total: s.total,
    champion: r.champions.includes(s.id),
  }))
  return {
    done: r.done,
    tie: r.tie,
    mode: session.mode,
    partiCount: session.partis.filter((p) => p.hands.length > 0).length,
    handCount: handCount(session),
    rows,
  }
}

/** Paylaşım metni: "Şampiyon: Ali & Can (2 parti, 310 puan)" gibi tek satır. */
export function resultText(session) {
  const d = describeSession(session)
  const part = (row) => `${row.name} ${row.total}`
  const scores = d.rows.map(part).join(', ')
  if (!d.done) return `${SITE_NAME}, canlı skor: ${scores}`
  const champs = d.rows.filter((row) => row.champion).map((row) => row.name)
  const head = d.tie ? `Berabere: ${champs.join(' ve ')}` : `Şampiyon: ${champs[0]}`
  return `${SITE_NAME}. ${head}. ${scores}`
}

const nameKey = (name) => name.trim().toLocaleLowerCase('tr')

/**
 * Birden fazla oturumu kapsayan oyuncu istatistiği. Oyuncular isimle eşleştirilir
 * (büyük/küçük harf fark etmez); hesap olmadığı için başka bir bağ yoktur.
 * Dönen liste en çok oturum oynayandan aza doğru sıralıdır.
 */
export function careerStats(sessions) {
  const byName = new Map()
  for (const session of sessions) {
    if (handCount(session) === 0) continue
    const r = sessionResult(session)
    const sideOf = Object.fromEntries(r.sides.flatMap((s) => s.playerIds.map((id) => [id, s.id])))
    for (const p of session.players) {
      const key = nameKey(p.name)
      if (!byName.has(key)) {
        byName.set(key, {
          name: p.name,
          sessions: 0,
          finishedSessions: 0,
          championships: 0,
          partiWins: 0,
          hands: 0,
          total: 0,
          finishes: 0,
          rekor: 0,
          cezaCount: 0,
        })
      }
      const row = byName.get(key)
      row.sessions += 1
      if (r.done) {
        row.finishedSessions += 1
        if (r.champion === sideOf[p.id]) row.championships += 1
      }
      row.partiWins += r.partiWins[sideOf[p.id]]
      for (const parti of session.partis) {
        for (const hand of parti.hands) {
          const e = entryOf(hand, p.id)
          row.hands += 1
          row.total += handScore(hand, p.id)
          if (e.kalan < 0) row.finishes += 1
          if (e.rekor) row.rekor += 1
          row.cezaCount += cezaCount(e)
        }
      }
    }
  }
  return [...byName.values()]
    .map((row) => ({ ...row, avg: row.hands ? Math.round((row.total / row.hands) * 10) / 10 : null }))
    .sort((a, b) => b.sessions - a.sessions || b.hands - a.hands || a.name.localeCompare(b.name, 'tr'))
}
