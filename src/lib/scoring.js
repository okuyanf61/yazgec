// Puan hesabı: arayüzden bağımsız saf fonksiyonlar.
// Toplamlar hiçbir yerde saklanmaz; her şey ellerden hesaplanır.
// 101'de düşük puan iyidir.

export const REKOR = 101
export const CEZA_ADIM = 101
export const ACAMADI = 202
export const BITTI = -101
export const CIFTE_BITTI = -202

export const CEZA_MIN = 10
export const CEZA_MAX = 260
/** Bir oyuncuya bir elde yazılabilecek ceza sayısı (sunucu da bundan fazlasını kabul etmez). */
export const CEZA_ADET_MAX = 20

/** Taşların üstündeki en büyük sayı. */
export const TAS_MAX = 13
/** Attığın taşla rakibin açarsa: seriyle (tek) açtıysa taşın bu kadar katı, çiftle açtıysa şu kadar katı ceza. */
export const CEZA_TEK_KAT = 10
export const CEZA_CIFT_KAT = 20

/** Açma barajı: seriden tek seferde en az bu kadar sayı, çiftten en az bu kadar çift. */
export const ACMA_SERI = 101
export const ACMA_CIFT = 5

/** Rekor eşiği: seriden en az bu sayıyla ya da en az bu kadar çiftle açan rekor yapar. */
export const REKOR_SERI = 150
export const REKOR_CIFT = 7

/**
 * Özel bitiş katsayısı. Üç özel bitişin her biri eldeki herkesin elde kalanını (bitenin −101'ini,
 * açamayanın 202'sini de) bu kadar katlar; birlikteyse çarpılır (1, 2 ya da 4).
 * Ceza ve rekor katlanmaz.
 *   çifte: çiftten açmış oyuncunun bitmesi
 *   okey:  son taş olarak okeyi atarak bitmek
 *   elden: kimse açmamışken tek seferde açıp bitmek
 */
export const OZEL_BITIS_KAT = 2
/** Çiftten açıp bitemeyen oyuncu, bitiş türünden bağımsız, kendi elde kalanını bu kadar katı yer. */
export const CIFT_ACAN_KAT = 2
/**
 * Cezalı oyunda: çiftten açıp bitemeyen oyuncunun elinde kalan (katlanmadan önceki ham toplam)
 * bu eşiğe ulaştıysa ayrıca bu kadar ceza yer. Öbür cezalar gibi katlanmaz.
 */
export const CIFT_CEZA_ESIK = 101
export const CIFT_CEZA = 101
export const CIFT_CEZA_ADI = 'Çiftten 101 ve üstü'

/** Elde kalan okey bu kadar sayılır. */
export const OKEY_KALAN = 101
/**
 * Bir elin alabileceği en büyük katsayı. Çifte bitiş ile elden bitiş birlikte olamaz (eldeki bütün
 * taşlar çift olarak açılırsa atacak taş kalmaz), bu yüzden en çok iki özel bitiş birleşir:
 * çifte + okeyle ya da elden + okeyle.
 */
export const KATSAYI_MAX = OZEL_BITIS_KAT ** 2

/**
 * El modeli. Katsayılar yalnızca bu modelle girilen ellere (`hand.m === EL_MODELI`) uygulanır.
 * Daha eski eller oldukları gibi okunur: orada "çifte bitti" −202 olarak yazılıydı ve rakiplerin
 * puanı elle katlanmış olabilir; toplamları değişmez.
 */
export const EL_MODELI = 2

export const OZEL_BITISLER = [
  { key: 'cift', kind: 'cifte', label: 'Çifte bitiş', short: 'Çifte' },
  { key: 'okey', kind: 'okey', label: 'Okeyle bitiş', short: 'Okeyle' },
  { key: 'elden', kind: 'elden', label: 'Elden bitiş', short: 'Elden' },
]

/** Geçerli tek ceza: 101 ya da 10'un katı (10–260). */
export function isValidCeza(n) {
  return n === CEZA_ADIM || (Number.isInteger(n) && n >= CEZA_MIN && n <= CEZA_MAX && n % 10 === 0)
}

/** Seçilebilen 10'un katı ceza tutarları. */
export const CEZA_TUTARLARI = Array.from(
  { length: (CEZA_MAX - CEZA_MIN) / 10 + 1 },
  (_, i) => CEZA_MIN + i * 10,
)

/**
 * Eski kayıtlardaki tek sayılı cezayı ceza listesine çevirir.
 * Önce 101'lere, kalanı 10'un katlarına böler (202 → [101, 101], 171 → [101, 70]).
 * Bölünemeyen tutar tek kalem olarak korunur; toplam hiçbir zaman değişmez.
 */
export function splitCeza(total) {
  if (!Number.isInteger(total) || total <= 0) return []
  for (let k = Math.floor(total / CEZA_ADIM); k >= 0; k--) {
    let rest = total - k * CEZA_ADIM
    if (rest % 10 !== 0) continue
    const list = Array(k).fill(CEZA_ADIM)
    while (rest > 0) {
      const part = Math.min(rest, CEZA_MAX)
      list.push(part)
      rest -= part
    }
    return list
  }
  return [total]
}

/**
 * Kaydı güncel biçime getirir: { kalan, cezalar: number[], rekor, cift?, okey?, elden?, ciftCeza? }.
 * Eski `ceza` alanını da okur.
 *   cift:  oyuncu çiftten açtı (bittiyse çifte bitiş)
 *   okey:  okeyle bitti (yalnızca bitende)
 *   elden: elden bitti (yalnızca bitende)
 */
export function normalizeEntry(entry) {
  const e = entry || {}
  const out = {
    kalan: e.kalan || 0,
    cezalar: Array.isArray(e.cezalar) ? e.cezalar : splitCeza(e.ceza || 0),
    rekor: !!e.rekor,
  }
  // İşaretler yalnızca işaretliyse taşınır; eski kayıtlar olduğu gibi kalır.
  if (e.cift) out.cift = true
  if (e.okey) out.okey = true
  if (e.elden) out.elden = true
  // Çiftten açıp eşiğin üstünde kalma cezası: el kaydedilirken yazılır (bkz. validateHand).
  if (e.ciftCeza) out.ciftCeza = true
  return out
}

export function cezaTotal(entry) {
  const e = normalizeEntry(entry)
  return e.cezalar.reduce((sum, c) => sum + c, 0) + (e.ciftCeza ? CIFT_CEZA : 0)
}

/** Kayıttaki ceza adedi (kendiliğinden yazılan çiftten cezası dahil). */
export function cezaCount(entry) {
  const e = normalizeEntry(entry)
  return e.cezalar.length + (e.ciftCeza ? 1 : 0)
}

/**
 * Oyuncu açamadı mı: elinde 202 yazıyor ve çiftten açtığı işaretli değil. Çiftten açıp elinde tam
 * 202 kalan oyuncu açmıştır (ör. bir okey ve 101'lik taş); ona 202 × 2 ve cezalı oyunda çift cezası yazılır.
 * Bu kuraldan önce 202'de çift işareti hiç saklanmadığı için kayıtlı eller olduğu gibi okunur.
 */
export const isAcamadi = (entry) => entry.kalan === ACAMADI && !entry.cift

/**
 * Çiftten açıp eşiğin üstünde kalma cezası bu kayda uyar mı. Yalnızca cezalı oyunda; elde kalan
 * katlanmadan önceki ham toplamdır. Biten, açamayan ve eşi biten oyuncuya uymaz.
 */
export function ciftCezaApplies({ kalan, cift, cezali = true, zeroed = false }) {
  return !!cezali && !!cift && !zeroed && kalan >= CIFT_CEZA_ESIK
}

/** Bir oyuncunun bir eldeki kaydı (yoksa sıfır). */
export function entryOf(hand, playerId) {
  return normalizeEntry(hand.entries?.[playerId])
}

/**
 * Tek başına bir kaydın puanı: elde kalan + cezalar − rekor. Katsayı uygulanmaz
 * (katsayı ele bağlıdır; elin içindeki puan için handScore kullanılır).
 */
export function entryScore(entry) {
  const e = normalizeEntry(entry)
  return e.kalan + cezaTotal(e) - (e.rekor ? REKOR : 0)
}

/** Katsayıların uygulandığı el mi (yeni modelle girilmiş). */
export const isKatsayili = (hand) => hand?.m === EL_MODELI

/** Eli bitiren oyuncunun kimliği; bitiren yoksa (deste bitti) null. */
export function finisherOf(hand) {
  for (const [id, e] of Object.entries(hand.entries || {})) if ((e?.kalan || 0) < 0) return id
  return null
}

/** Bitenin özel bitişleri: OZEL_BITISLER'den, o elde geçerli olanlar. */
export function ozelBitisler(hand) {
  const id = isKatsayili(hand) ? finisherOf(hand) : null
  if (!id) return []
  const e = entryOf(hand, id)
  return OZEL_BITISLER.filter((b) => e[b.key])
}

/**
 * Elin katsayısı: özel bitiş başına ikiye katlanır (1, 2, 4). Bitiren yoksa 1.
 * Çifte + elden birlikte girilemez; eski bir kayıtta varsa yazıldığı gibi (8) okunur.
 */
export function handKatsayi(hand) {
  return OZEL_BITIS_KAT ** ozelBitisler(hand).length
}

/**
 * Bir oyuncunun bir eldeki puanının dökümü.
 * Dönen: {
 *   durum: 'bitti' | 'acamadi' | 'es' | 'kalan',
 *   taban,              // katlanmadan önce: −101, 202 ya da elde kalan
 *   carpanlar,          // [{ kind, label, kat }] sırayla uygulanır
 *   kalanPuan,          // taban × çarpanlar
 *   cezalar, rekor,     // katlanmaz
 *   toplam
 * }
 */
export function handParts(hand, playerId, teams = null) {
  const e = entryOf(hand, playerId)
  const partnerFinished = partnerFinishedIn(hand, teams, playerId)
  let durum = 'kalan'
  if (e.kalan < 0) durum = 'bitti'
  else if (isAcamadi(e)) durum = 'acamadi'
  else if (partnerFinished && e.kalan === 0) durum = 'es'

  const carpanlar = []
  if (isKatsayili(hand) && durum !== 'es') {
    if (durum === 'kalan' && e.cift) {
      carpanlar.push({ kind: 'cift', label: 'Çiftten açtı', kat: CIFT_ACAN_KAT })
    }
    for (const b of ozelBitisler(hand)) carpanlar.push({ kind: b.kind, label: b.label, kat: OZEL_BITIS_KAT })
  }
  const kalanPuan = carpanlar.reduce((n, c) => n * c.kat, e.kalan)
  const ceza = cezaTotal(e)
  return {
    durum,
    taban: e.kalan,
    carpanlar,
    kalanPuan,
    cezalar: e.cezalar,
    ciftCeza: e.ciftCeza ? CIFT_CEZA : 0,
    rekor: e.rekor,
    toplam: kalanPuan + ceza - (e.rekor ? REKOR : 0),
  }
}

/**
 * Bir elin, bir oyuncu için kalem kalem dökümü (itirazlarda bakılır). Her kalem ayrı satırdır.
 * Dönen: [{ kind, label, value }]. kind 'carpan' satırında value çarpandır (× 2);
 * kind 'ara' satırı çarpımın sonucudur.
 */
export function handLines(hand, playerId, teams = null) {
  const parts = handParts(hand, playerId, teams)
  const lines = []
  if (parts.durum === 'bitti') {
    const legacyCifte = parts.taban === CIFTE_BITTI
    lines.push({ kind: 'bitti', label: legacyCifte ? 'Çifte bitti' : 'Bitti', value: parts.taban })
  } else if (parts.durum === 'acamadi') lines.push({ kind: 'acamadi', label: 'Açamadı', value: parts.taban })
  else if (parts.durum === 'es') lines.push({ kind: 'kalan', label: 'Eşi bitti', value: 0 })
  else lines.push({ kind: 'kalan', label: 'Elde kalan', value: parts.taban })
  for (const c of parts.carpanlar) lines.push({ kind: 'carpan', label: c.label, value: c.kat })
  if (parts.carpanlar.length) {
    lines.push({ kind: parts.durum === 'bitti' ? 'ara-bitti' : 'ara', label: 'Eder', value: parts.kalanPuan })
  }
  for (const c of parts.cezalar) lines.push({ kind: 'ceza', label: 'Ceza', value: c })
  if (parts.ciftCeza) lines.push({ kind: 'ceza', label: CIFT_CEZA_ADI, value: parts.ciftCeza })
  if (parts.rekor) lines.push({ kind: 'rekor', label: 'Rekor', value: -REKOR })
  return lines
}

/** Tek satırda hesap: "30 × 2 × 2 + 101 = 221". Çarpan, ceza ve rekor yoksa yalnızca sonuç. */
export function handFormula(hand, playerId, teams = null) {
  const parts = handParts(hand, playerId, teams)
  const fmt = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n))
  const terms = [fmt(parts.taban), ...parts.carpanlar.map((c) => `× ${c.kat}`)]
  for (const c of parts.cezalar) terms.push(`+ ${c}`)
  if (parts.ciftCeza) terms.push(`+ ${parts.ciftCeza}`)
  if (parts.rekor) terms.push(`− ${REKOR}`)
  return terms.length > 1 ? `${terms.join(' ')} = ${fmt(parts.toplam)}` : `= ${fmt(parts.toplam)}`
}

/**
 * Tek başına bir kaydın dökümü (katsayısız). Eski eller ve testler için durur;
 * ekranlar handLines kullanır.
 */
export function entryLines(entry, { partnerFinished = false } = {}) {
  const e = normalizeEntry(entry)
  const lines = []
  if (e.kalan === BITTI) lines.push({ kind: 'bitti', label: 'Bitti', value: BITTI })
  else if (e.kalan === CIFTE_BITTI) lines.push({ kind: 'bitti', label: 'Çifte bitti', value: CIFTE_BITTI })
  else if (isAcamadi(e)) lines.push({ kind: 'acamadi', label: 'Açamadı', value: ACAMADI })
  else if (partnerFinished && e.kalan === 0) lines.push({ kind: 'kalan', label: 'Eşi bitti', value: 0 })
  else lines.push({ kind: 'kalan', label: 'Elde kalan', value: e.kalan })
  for (const c of e.cezalar) lines.push({ kind: 'ceza', label: 'Ceza', value: c })
  if (e.rekor) lines.push({ kind: 'rekor', label: 'Rekor', value: -REKOR })
  return lines
}

/** Bu elde oyuncunun eşi bitti mi (eşli oyun). */
export function partnerFinishedIn(hand, teams, playerId) {
  const partner = partnerOf(teams, playerId)
  return partner ? entryOf(hand, partner).kalan < 0 : false
}

/** Bir oyuncunun bir elde yazılan puanı: elde kalan × katsayılar + cezalar − rekor. */
export function handScore(hand, playerId) {
  return handParts(hand, playerId).toplam
}

/** Bir partide oyuncu başına toplam. */
export function partiPlayerTotals(parti, players) {
  const totals = {}
  for (const p of players) {
    totals[p.id] = parti.hands.reduce((sum, h) => sum + handScore(h, p.id), 0)
  }
  return totals
}

/** Bütün oturumda oyuncu başına toplam. */
export function sessionPlayerTotals(session) {
  const totals = Object.fromEntries(session.players.map((p) => [p.id, 0]))
  for (const parti of session.partis) {
    const t = partiPlayerTotals(parti, session.players)
    for (const p of session.players) totals[p.id] += t[p.id]
  }
  return totals
}

/**
 * Yarışan taraflar: tekli modda her oyuncu, eşli modda her çift. Çift, oyuncularının adıyla anılır.
 * Sıra oturma sırasını izler (çiftte ilk oturan eşe göre).
 */
export function sides(session) {
  const byId = Object.fromEntries(session.players.map((p) => [p.id, p]))
  if (session.mode === 'team' && session.teams) {
    return session.teams.map((ids, i) => ({
      id: `t${i}`,
      playerIds: ids,
      name: ids.map((id) => byId[id]?.name ?? '?').join(' & '),
    }))
  }
  return session.players.map((p) => ({
    id: p.id,
    playerIds: [p.id],
    name: p.name,
  }))
}

/** Oyuncu toplamlarından taraf toplamları. */
export function sideTotals(sideList, playerTotals) {
  const totals = {}
  for (const s of sideList) {
    totals[s.id] = s.playerIds.reduce((sum, id) => sum + (playerTotals[id] || 0), 0)
  }
  return totals
}

/** En düşük toplamı olan tarafların kimlikleri (beraberlikte birden fazla). */
export function leaders(sideList, totals) {
  if (sideList.length === 0) return []
  const min = Math.min(...sideList.map((s) => totals[s.id]))
  return sideList.filter((s) => totals[s.id] === min).map((s) => s.id)
}

/**
 * Sıralama: düşük puan önde. Eşit puanlılar aynı sırayı paylaşır (1, 1, 3).
 * Dönen liste: [{ id, total, rank }]
 */
export function ranking(sideList, totals) {
  const sorted = sideList
    .map((s) => ({ id: s.id, total: totals[s.id] }))
    .sort((a, b) => a.total - b.total)
  let rank = 0
  return sorted.map((row, i) => {
    if (i === 0 || row.total !== sorted[i - 1].total) rank = i + 1
    return { ...row, rank }
  })
}

export function isPartiDone(parti) {
  return parti.hands.length > 0 && (parti.ended || parti.hands.length >= parti.target)
}

/**
 * Bir partinin sonucu.
 * winners: bitmiş partide en düşük toplamlı taraf(lar); bitmemişse boş.
 * Tek kazanan varsa partiyi o alır; birden fazlaysa parti berabere.
 */
export function partiResult(parti, session) {
  const sideList = sides(session)
  const playerTotals = partiPlayerTotals(parti, session.players)
  const totals = sideTotals(sideList, playerTotals)
  const done = isPartiDone(parti)
  const winners = done ? leaders(sideList, totals) : []
  return {
    done,
    playerTotals,
    totals,
    winners,
    winner: winners.length === 1 ? winners[0] : null,
    tie: winners.length > 1,
  }
}

/** Oturum açık uçludur: masadakiler "Oturumu bitir" deyince biter. */
export function isSessionDone(session) {
  return !!session.finished && session.partis.every(isPartiDone)
}

/** Eşli oyunda bir oyuncunun eşi (tekli oyunda null). */
export function partnerOf(teams, playerId) {
  const team = teams?.find((ids) => ids.includes(playerId))
  return team ? team.find((id) => id !== playerId) ?? null : null
}

/**
 * Taslakta biten oyuncunun eşi: eşli oyunda bitenin eşine elde kalan yazılmaz (0),
 * cezası ve rekoru yine işlenir. Biten yoksa ya da tekli oyunsa null.
 */
export function finisherPartner(draft, players, teams) {
  if (!teams) return null
  const finishers = players.filter((p) => Number(draft[p.id]?.kalan) < 0)
  return finishers.length === 1 ? partnerOf(teams, finishers[0].id) : null
}

/**
 * Oturumun sonucu.
 * O ana kadar oynanan partilere göre: önce alınan parti sayısına bakılır; eşitse genel toplamı düşük olan öndedir;
 * o da eşitse beraberlik vardır ve tek şampiyon ilan edilmez.
 */
export function sessionResult(session) {
  const sideList = sides(session)
  const playerTotals = sessionPlayerTotals(session)
  const totals = sideTotals(sideList, playerTotals)
  const partiResults = session.partis.map((p) => partiResult(p, session))
  const partiWins = Object.fromEntries(sideList.map((s) => [s.id, 0]))
  for (const r of partiResults) if (r.winner) partiWins[r.winner] += 1

  const done = isSessionDone(session)
  const order = [...sideList].sort(
    (a, b) => partiWins[b.id] - partiWins[a.id] || totals[a.id] - totals[b.id],
  )
  let rank = 0
  const standings = order.map((s, i) => {
    const prev = order[i - 1]
    if (!prev || partiWins[prev.id] !== partiWins[s.id] || totals[prev.id] !== totals[s.id]) {
      rank = i + 1
    }
    return { id: s.id, partiWins: partiWins[s.id], total: totals[s.id], rank }
  })
  const champions = done ? standings.filter((s) => s.rank === 1).map((s) => s.id) : []

  return {
    done,
    sides: sideList,
    playerTotals,
    totals,
    partiResults,
    partiWins,
    standings,
    champions,
    champion: champions.length === 1 ? champions[0] : null,
    tie: champions.length > 1,
  }
}

/** Oturumda o an önde olan taraf(lar): şampiyon kuralıyla aynı ölçüt (önce alınan parti, eşitse genel toplam). */
export function sessionLeaders(session) {
  return sessionResult(session).standings.filter((s) => s.rank === 1).map((s) => s.id)
}

/** Oturumdaki sıra: { [tarafKimliği]: sıra }. Ölçüt sessionLeaders ile aynıdır. */
export function sessionRanks(session) {
  return Object.fromEntries(sessionResult(session).standings.map((s) => [s.id, s.rank]))
}

/** Oyuncu başına rekor sayısı (bütün oturum ya da tek parti). */
export function rekorCounts(partis, players) {
  const counts = Object.fromEntries(players.map((p) => [p.id, 0]))
  for (const parti of partis) {
    for (const hand of parti.hands) {
      for (const p of players) if (entryOf(hand, p.id).rekor) counts[p.id] += 1
    }
  }
  return counts
}

/** El girişi taslağı değişti mi (düzeltme ekranı açılıp hiçbir şeye dokunulmadan kaydedildiyse hayır). */
export const sameDraft = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * El girişini doğrular.
 * `draft`: { [playerId]: { kalan: string|number, cezalar: number[], rekor, cift, okey, elden, ciftCezaYok } }
 * `teams` verilirse bitenin eşinin elde kalan puanı 0 yazılır.
 * `cezali`: oyun cezalı mı (varsayılan evet). Cezalı oyunda çiftten açıp eşiğin üstünde kalana
 * ceza kendiliğinden yazılır; oyuncu onu kaldırdıysa (`ciftCezaYok`) yazılmaz.
 * Dönen: { errors: string[], emptyIds: string[], noFinisher: bool, entries }
 * errors varsa el kaydedilemez. emptyIds (boş puan 0 sayılır) ve noFinisher (biten yok: deste
 * bittiyse olur) yalnızca uyarıdır.
 */
export function validateHand(draft, players, teams = null, { cezali = true } = {}) {
  const zeroId = finisherPartner(draft, players, teams)
  const errors = []
  const emptyIds = []
  const entries = {}
  const finisherIds = []

  const toInt = (v) => {
    if (v === '' || v === null || v === undefined) return null
    const n = typeof v === 'number' ? v : Number(String(v).trim())
    return Number.isInteger(n) ? n : NaN
  }

  for (const p of players) {
    const d = draft[p.id] || {}
    const kalan = p.id === zeroId ? 0 : toInt(d.kalan)
    const cezalar = Array.isArray(d.cezalar) ? d.cezalar : []
    if (Number.isNaN(kalan)) errors.push(`${p.name}: elde kalan puan tam sayı olmalı.`)
    if (!cezalar.every(isValidCeza)) {
      errors.push(`${p.name}: ceza 101 ya da 10'un katı (10–260) olmalı.`)
    }
    if (cezalar.length > CEZA_ADET_MAX) errors.push(`${p.name}: bir elde en fazla ${CEZA_ADET_MAX} ceza yazılabilir.`)
    if (kalan === null) emptyIds.push(p.id)
    const finished = typeof kalan === 'number' && kalan < 0
    if (finished) {
      finisherIds.push(p.id)
      if (kalan !== BITTI) errors.push(`${p.name}: eksi puan yalnızca bitince yazılır (−101).`)
    }
    // 202 yazan oyuncu, çiftten açtığı işaretli değilse açamamıştır.
    const unopened = kalan === ACAMADI && !d.cift
    const opened = !finished && !unopened && p.id !== zeroId
    const entry = { kalan: kalan || 0, cezalar: [...cezalar], rekor: !!d.rekor }
    // İşaretler yalnızca anlamlı oldukları yerde saklanır.
    if (d.cift && (finished || opened)) entry.cift = true
    if (d.okey && finished) entry.okey = true
    if (d.elden && finished) entry.elden = true
    // Açamayan oyuncu açmamıştır; rekor açışla yapılır.
    if (unopened && d.rekor) errors.push(`${p.name}: açamayan oyuncuya rekor yazılmaz; "Rekor"u kaldır.`)
    // Düzeltilen elde kayıtlı çift cezası, oyun sonradan cezasıza çevrilmiş olsa da durur
    // (girilmiş eller değişmez); oyuncu isterse elle kaldırır.
    if (
      !d.ciftCezaYok &&
      opened &&
      ciftCezaApplies({ kalan: entry.kalan, cift: entry.cift, cezali: cezali || !!d.ciftCezaKayitli, zeroed: p.id === zeroId })
    ) {
      entry.ciftCeza = true
    }
    entries[p.id] = entry
  }
  if (finisherIds.length > 1) errors.push('Bir elde en fazla bir kişi bitebilir.')
  for (const p of players) {
    if (entries[p.id].cift && entries[p.id].elden) {
      errors.push(`${p.name}: çifte bitiş ile elden bitiş birlikte olamaz; birini kaldır.`)
    }
  }

  // Elden bitiş: kimse açmamışken bitmek. Başka biri açmış görünüyorsa çelişki vardır.
  const finisher = finisherIds.length === 1 ? finisherIds[0] : null
  if (finisher && entries[finisher].elden) {
    const opened = players.filter(
      (p) => p.id !== finisher && p.id !== zeroId && !isAcamadi(entries[p.id]),
    )
    if (opened.length) {
      errors.push(
        `Elden bitişte başka kimse açmış olamaz: ${opened.map((p) => p.name).join(', ')} için "Açamadı" seç ya da "Elden"i kaldır.`,
      )
    }
  }

  // Hiç kimse açamadan taşlar bittiyse el sayılmaz, yeniden dağıtılır: yazboza girmez.
  if (finisherIds.length === 0 && players.length > 0 && players.every((p) => isAcamadi(entries[p.id]))) {
    errors.push('Kimse açamadıysa el sayılmaz; taşlar yeniden dağıtılır. Bu el yazılmaz.')
  }

  return { errors, emptyIds, noFinisher: finisherIds.length === 0, entries }
}

// Ad içinde görünmeyen ya da yazının yönünü değiştiren karakterler: sıfır genişlikli boşluklar,
// yön işaretleri ve yön değiştiriciler, görünmez dolgu harfleri. (Emoji birleştirici U+200D kalır.)
const HIDDEN_CHARS = /[\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u2069\u061C\uFEFF\u00AD\u115F\u1160\u3164\uFFA0\u2800]/g

/** Oyuncu adını temizler: görünmez ve yön değiştiren karakterler atılır, baş ve sondaki boşluk kırpılır. */
export const cleanName = (name) => String(name).replace(HIDDEN_CHARS, '').trim()

/** Kurulum doğrulaması. Dönen: { errors: { names: {index: mesaj}, teams: mesaj|null }, ok } */
export function validateSetup({ mode, names, teamOf }) {
  const nameErrors = {}
  const seen = new Map()
  names.forEach((raw, i) => {
    const name = cleanName(raw)
    if (!name) {
      nameErrors[i] = 'İsim boş olamaz.'
      return
    }
    const key = name.toLocaleLowerCase('tr')
    if (seen.has(key)) nameErrors[i] = 'Bu isim başka bir oyuncuda var.'
    else seen.set(key, i)
  })

  let teams = null
  if (mode === 'team') {
    const counts = {}
    for (let i = 0; i < names.length; i++) counts[teamOf[i]] = (counts[teamOf[i]] || 0) + 1
    const teamCount = names.length / 2
    const ok =
      Number.isInteger(teamCount) &&
      Object.keys(counts).length === teamCount &&
      Object.values(counts).every((c) => c === 2)
    if (!ok) teams = 'Her çiftte tam iki kişi olmalı.'
  }
  return { errors: { names: nameErrors, teams }, ok: Object.keys(nameErrors).length === 0 && !teams }
}
