// Sunucuyla alışverişte kullanılan oturum biçimi. Hem tarayıcı hem Worker bu dosyayı kullanır.
//
// cleanSession, dışarıdan gelen veriyi alan alan yeniden kurar: bilinmeyen alanlar atılır,
// sınır dışı her şey reddedilir. Böylece sunucuya yalnızca yazboz oturumu girer ve izleyen
// ekran sunucudan geleni doğrulamadan çizmez.

import { BITTI, CEZA_ADET_MAX, CIFT_CEZA_ESIK, EL_MODELI, cleanName, isValidCeza } from './scoring.js'

export const WIRE_VERSION = 2
/**
 * Sınırlar. Asıl sınır gövdenin boyutudur: 5 parti × 13 ellik cezalı, eşli bir oyun 15–20 KB tutar.
 * Parti, el ve ceza sayıları ayrıca sınırlıdır; uygulama aynı sayıları kullanır (session.js, scoring.js),
 * yani uygulamanın yazdığı her oyun bu biçimden geçer. Boyutu aşan oyun cihazda sürer, paylaşımı durur
 * (bkz. sync.js, "too_big").
 */
export const MAX_BODY_BYTES = 32 * 1024
export const MAX_PARTIS = 40
export const MAX_HANDS = 40
export const MAX_CEZA_PER_ENTRY = CEZA_ADET_MAX
export const NAME_LIMIT = 12

/** Paylaşım kimliği: 20 karakter, karışmayan küçük harf ve rakamlar (yaklaşık 99 bit). */
export const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
export const ID_LENGTH = 20
export const ID_PATTERN = /^[abcdefghjkmnpqrstuvwxyz23456789]{20}$/
/** Yazma anahtarı: 32 rastgele bayt, base64url (43 karakter). */
export const KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/

const PLAYER_IDS = ['o1', 'o2', 'o3', 'o4']
const ENTRY_FLAGS = ['cift', 'okey', 'elden', 'ciftCeza']

class WireError extends Error {}

const fail = (msg) => {
  throw new WireError(msg)
}

const int = (v, min, max, what) => {
  if (!Number.isInteger(v) || v < min || v > max) fail(`${what} geçersiz`)
  return v
}

const shortId = (v, what) => {
  if (typeof v !== 'string' || !/^[a-z0-9]{1,24}$/i.test(v)) fail(`${what} geçersiz`)
  return v
}

function cleanEntry(e) {
  if (!e || typeof e !== 'object') fail('el kaydı geçersiz')
  const cezalar = Array.isArray(e.cezalar) ? e.cezalar : fail('ceza listesi geçersiz')
  if (cezalar.length > MAX_CEZA_PER_ENTRY) fail('çok fazla ceza')
  const entry = {
    kalan: int(e.kalan, -202, 9999, 'elde kalan'),
    cezalar: cezalar.map((c) => int(c, 1, 9999, 'ceza')),
    rekor: e.rekor === true,
  }
  // Özel bitiş işaretleri yalnızca işaretliyse taşınır; eski biçimli kayıt olduğu gibi kalır.
  for (const flag of ENTRY_FLAGS) if (e[flag] === true) entry[flag] = true
  return entry
}

/**
 * Sıkı denetim (sunucuya yazarken): güncel modelle girilen bir el, uygulamanın el girişinin
 * üretebileceği türden olmalı. Böylece linkin sahibi, uygulamanın hesapladığı sanılan uydurma bir
 * skor (birkaç bitiren, sekiz katlı bitiş, yersiz çift cezası) yayınlayamaz. Eski biçimli eller
 * (modeli olmayanlar) bu denetime girmez; yazıldıkları gibi kalır.
 */
function checkHand(entries) {
  const list = PLAYER_IDS.map((id) => entries[id])
  if (list.filter((e) => e.kalan < 0).length > 1) fail('bir elde birden fazla bitiren')
  for (const e of list) {
    const finished = e.kalan < 0
    if (finished && e.kalan !== BITTI) fail('bitiş puanı geçersiz')
    if ((e.okey || e.elden) && !finished) fail('özel bitiş bitmeyen oyuncuda')
    if (e.cift && e.elden) fail('çifte bitiş ile elden bitiş birlikte')
    if (e.ciftCeza && !(e.cift && !finished && e.kalan >= CIFT_CEZA_ESIK)) fail('çift cezası yersiz')
    if (!e.cezalar.every(isValidCeza)) fail('ceza tutarı geçersiz')
  }
}

function cleanHand(h, strict) {
  if (!h || typeof h !== 'object' || !h.entries || typeof h.entries !== 'object') fail('el geçersiz')
  const entries = {}
  for (const id of PLAYER_IDS) entries[id] = cleanEntry(h.entries[id])
  const hand = { id: shortId(h.id, 'el kimliği'), entries }
  // El modeli: yalnızca bilinen model taşınır. Modeli olmayan el eski biçimdir (katsayısız).
  if (h.m !== undefined && h.m !== null) {
    if (h.m !== EL_MODELI) fail('el modeli desteklenmiyor')
    hand.m = EL_MODELI
    if (strict) checkHand(entries)
  }
  return hand
}

function cleanParti(p, strict) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.hands)) fail('parti geçersiz')
  if (p.hands.length > MAX_HANDS) fail('çok fazla el')
  return {
    id: shortId(p.id, 'parti kimliği'),
    target: int(p.target, 1, MAX_HANDS, 'el sayısı'),
    ended: p.ended === true,
    hands: p.hands.map((h) => cleanHand(h, strict)),
  }
}

/**
 * Doğrulanmış, yalnızca bilinen alanları taşıyan oturumu döndürür; geçersizse hata fırlatır.
 * `strict`: sunucuya yazarken kullanılır; uygulamanın üretemeyeceği eller ve görünmez karakterli
 * adlar reddedilir. Okurken (izleyen ekran, cihazdaki Geçmiş) gevşek hali kullanılır ki önceden
 * kaydedilmiş hiçbir oyun kaybolmasın; adlardaki görünmez karakterler orada sessizce atılır.
 */
export function cleanSession(s, { strict = false } = {}) {
  if (!s || typeof s !== 'object') fail('oturum geçersiz')
  if (s.version !== WIRE_VERSION) fail('oturum sürümü desteklenmiyor')
  if (s.mode !== 'single' && s.mode !== 'team') fail('oyun türü geçersiz')

  if (!Array.isArray(s.players) || s.players.length !== PLAYER_IDS.length) fail('oyuncular geçersiz')
  const players = s.players.map((p, i) => {
    if (!p || p.id !== PLAYER_IDS[i] || typeof p.name !== 'string') fail('oyuncu geçersiz')
    const name = cleanName(p.name)
    if (strict && name !== p.name.trim()) fail('isimde görünmez karakter')
    if (!name || [...name].length > NAME_LIMIT || /[\u0000-\u001f\u007f]/.test(name)) fail('isim geçersiz')
    return { id: p.id, name }
  })

  let teams = null
  if (s.mode === 'team') {
    if (!Array.isArray(s.teams) || s.teams.length !== 2) fail('çiftler geçersiz')
    teams = s.teams.map((t) => {
      if (!Array.isArray(t) || t.length !== 2) fail('çift geçersiz')
      return t.map((id) => (PLAYER_IDS.includes(id) ? id : fail('çift geçersiz')))
    })
    if (new Set(teams.flat()).size !== PLAYER_IDS.length) fail('çiftler geçersiz')
  }

  if (!Array.isArray(s.partis) || s.partis.length < 1 || s.partis.length > MAX_PARTIS) {
    fail('partiler geçersiz')
  }
  if (typeof s.createdAt !== 'string' || s.createdAt.length > 40 || Number.isNaN(Date.parse(s.createdAt))) {
    fail('tarih geçersiz')
  }

  const clean = {
    version: WIRE_VERSION,
    id: shortId(s.id, 'oturum kimliği'),
    createdAt: s.createdAt,
    mode: s.mode,
    players,
    teams,
    handsPerParti: int(s.handsPerParti, 1, MAX_HANDS, 'el sayısı'),
    finished: s.finished === true,
    partis: s.partis.map((p) => cleanParti(p, strict)),
  }
  // Oyun çeşidi: yalnızca cezasız oyunda taşınır. Alanı olmayan (eski) oyun cezalıdır.
  if (s.cezasiz === true) clean.cezasiz = true
  return clean
}

/** cleanSession'ın hata fırlatmayan hali: geçersizse null. */
export function tryCleanSession(s) {
  try {
    return cleanSession(s)
  } catch {
    return null
  }
}

/** Sunucuya gidecek gövdenin bayt olarak boyutu. */
export const wireBytes = (rev, session) => new TextEncoder().encode(JSON.stringify({ rev, session })).length

/** Bu orandan sonra uygulama "oyun çok uzadı" diye uyarır. */
export const NEAR_LIMIT = 0.85
export const nearWireLimit = (session) => wireBytes(1, session) > MAX_BODY_BYTES * NEAR_LIMIT
