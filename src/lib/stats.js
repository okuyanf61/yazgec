// Kişisel analiz: oyuncu ve çift bazlı sayılar. Saf fonksiyonlar; her şey ellerden hesaplanır.

import {
  isAcamadi,
  CIFTE_BITTI,
  cezaCount,
  cezaTotal,
  entryOf,
  handScore,
  isKatsayili,
  partnerFinishedIn,
} from './scoring.js'

/**
 * Verilen partilerdeki eller üzerinden oyuncu başına analiz.
 * Dönen: { [playerId]: {
 *   hands, total,
 *   bitti, cifte, acamadi,    // bitti: özel olmayan bitiş; cifte: çifte bitiş
 *   bitirme, okeyle, elden,   // bitirme: bütün bitişler; okeyle ve elden çifteyle birlikte olabilir
 *   ciftAcma,                 // çiftten açıp bitemediği eller
 *   openHands, avgKalan,      // açtığı eller: bitmediği, açamadığı ve eşinin bitmediği eller
 *   cezaCount, cezaTotal, rekor,
 *   best, worst               // en düşük ve en yüksek el puanı (el yoksa null)
 * } }
 */
export function playerStats(partis, players, teams = null) {
  const stats = {}
  for (const p of players) {
    const s = {
      hands: 0,
      total: 0,
      bitti: 0,
      cifte: 0,
      acamadi: 0,
      bitirme: 0,
      okeyle: 0,
      elden: 0,
      ciftAcma: 0,
      openHands: 0,
      avgKalan: null,
      cezaCount: 0,
      cezaTotal: 0,
      rekor: 0,
      best: null,
      worst: null,
    }
    let kalanSum = 0
    for (const parti of partis) {
      for (const hand of parti.hands) {
        const e = entryOf(hand, p.id)
        const score = handScore(hand, p.id)
        const yeni = isKatsayili(hand)
        s.hands += 1
        s.total += score
        if (e.kalan < 0) {
          // Eski ellerde çifte bitiş −202 olarak yazılıydı.
          const cifte = !!e.cift || e.kalan === CIFTE_BITTI
          s.bitirme += 1
          if (cifte) s.cifte += 1
          if (yeni && e.okey) s.okeyle += 1
          if (yeni && e.elden) s.elden += 1
          if (!cifte && !(yeni && (e.okey || e.elden))) s.bitti += 1
        } else if (isAcamadi(e)) s.acamadi += 1
        else if (!partnerFinishedIn(hand, teams, p.id)) {
          s.openHands += 1
          kalanSum += e.kalan
          if (yeni && e.cift) s.ciftAcma += 1
        }
        s.cezaCount += cezaCount(e)
        s.cezaTotal += cezaTotal(e)
        if (e.rekor) s.rekor += 1
        if (s.best === null || score < s.best) s.best = score
        if (s.worst === null || score > s.worst) s.worst = score
      }
    }
    if (s.openHands) s.avgKalan = Math.round((kalanSum / s.openHands) * 10) / 10
    stats[p.id] = s
  }
  return stats
}

/** Taraf (çift) bazlı toplamlar: oyuncu analizlerinin toplamı. */
export function sideStats(sideList, stats) {
  const out = {}
  for (const side of sideList) {
    const members = side.playerIds.map((id) => stats[id])
    const sum = (key) => members.reduce((n, m) => n + (m?.[key] || 0), 0)
    out[side.id] = {
      total: sum('total'),
      bitirme: sum('bitirme'),
      acamadi: sum('acamadi'),
      cezaCount: sum('cezaCount'),
      cezaTotal: sum('cezaTotal'),
      rekor: sum('rekor'),
    }
  }
  return out
}
