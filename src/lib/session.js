// Oturum → parti → el veri modeli ve değiştirme işlemleri (hepsi saf fonksiyon).
//
// session = {
//   version, id, createdAt,
//   mode: 'single' | 'team',
//   players: [{ id, name }],            // oturma sırası, her zaman 4 kişi
//   teams: [[playerId, playerId], [playerId, playerId]] | null,
//   handsPerParti, finished,           // parti sayısı baştan belli değildir
//   cezasiz?: true,                    // yalnızca cezasız oyunda vardır; yoksa oyun cezalıdır
//   partis: [{ id, target, ended, hands: [{ id, m, entries: { [playerId]: { kalan, cezalar: [], rekor, cift?, okey?, elden? } } }] }]
//
// `m` elin modelidir (bkz. scoring.js, EL_MODELI): m'si olan ellerde özel bitiş katsayıları uygulanır;
// m'si olmayan eski eller yazıldıkları gibi okunur.
//
// Sürüm 1'de ceza tek sayıydı (`ceza`) ve parti sayısı sabitti (`partiCount`); migrateSession çevirir.
// }

import { EL_MODELI, cleanName, isPartiDone, isSessionDone, normalizeEntry } from './scoring.js'
import { MAX_HANDS, MAX_PARTIS } from './wire.js'

export const VERSION = 2
export const NAME_MAX = 12
export const SESSION_KEY = 'yazgec.session'
export const PREFS_KEY = 'yazgec.prefs'

let counter = 0
const uid = (prefix) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`

const newParti = (target) => ({ id: uid('p'), target, ended: false, hands: [] })

/** 101 dört kişiyle oynanır: tekli ya da iki çift. */
export const PLAYER_COUNT = 4

/**
 * Dört oyuncunun iki çifte ayrılabileceği üç yol (oturma sırasındaki yere göre çift numarası).
 * İlki varsayılan: karşılıklı oturanlar eş (1. ile 3., 2. ile 4.).
 */
export const PAIRINGS = [
  [0, 1, 0, 1],
  [0, 0, 1, 1],
  [0, 1, 1, 0],
]

export function createSession({ mode, names, teamOf, handsPerParti, cezasiz = false }) {
  const players = names.map((name, i) => ({ id: `o${i + 1}`, name: cleanName(name) }))
  let teams = null
  if (mode === 'team') {
    const groups = new Map()
    players.forEach((p, i) => {
      const key = teamOf[i]
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(p.id)
    })
    teams = [...groups.values()]
  }
  const session = {
    version: VERSION,
    id: uid('s'),
    createdAt: new Date().toISOString(),
    mode,
    players,
    teams,
    handsPerParti,
    finished: false,
    partis: [newParti(handsPerParti)],
  }
  if (cezasiz) session.cezasiz = true
  return session
}

/** Oyun cezalı mı. Alan yalnızca cezasız oyunda vardır; eski kayıtlar cezalı sayılır. */
export const isCezali = (session) => session?.cezasiz !== true

/** Oyunun çeşidini değiştirir (yanlış seçildiyse). Girilmiş eller değişmez; sonraki ellere uygulanır. */
export function setCezali(session, cezali) {
  const { cezasiz: _old, ...rest } = session
  return cezali ? rest : { ...rest, cezasiz: true }
}

const mapParti = (session, partiId, fn) => ({
  ...session,
  partis: session.partis.map((p) => (p.id === partiId ? fn(p) : p)),
})

export function addHand(session, partiId, entries) {
  return mapParti(session, partiId, (p) => ({
    ...p,
    hands: [...p.hands, { id: uid('e'), m: EL_MODELI, entries }],
  }))
}

export function updateHand(session, partiId, handId, entries) {
  return mapParti(session, partiId, (p) => ({
    ...p,
    // Düzeltilen el güncel modelle kaydedilir: katsayıları uygulama hesaplar.
    hands: p.hands.map((h) => (h.id === handId ? { ...h, m: EL_MODELI, entries } : h)),
  }))
}

/** Partinin son elini siler. Erken bitirilmiş parti ve bitmiş oturum yeniden açılır. */
export function undoLastHand(session, partiId) {
  return mapParti({ ...session, finished: false }, partiId, (p) => ({
    ...p,
    ended: false,
    hands: p.hands.slice(0, -1),
  }))
}

export function endPartiEarly(session, partiId) {
  return mapParti(session, partiId, (p) => (p.hands.length ? { ...p, ended: true } : p))
}

/** Partiye bir el daha eklenebilir mi (el sayısı sınırı). */
export const canExtendParti = (parti) => parti.hands.length < MAX_HANDS
/** Yeni parti açılabilir mi (parti sayısı sınırı). */
export const canAddParti = (session) => session.partis.length < MAX_PARTIS

/** Bitmiş partiye bir el daha açar. */
export function extendParti(session, partiId) {
  const parti = session.partis.find((p) => p.id === partiId)
  if (!parti || !canExtendParti(parti)) return session
  return mapParti({ ...session, finished: false }, partiId, (p) => ({
    ...p,
    ended: false,
    target: p.hands.length + 1,
  }))
}

/** Son parti bittiyse sıradaki partiyi açar (bitmiş oturum da böyle devam eder). */
export function startNextParti(session) {
  const last = session.partis[session.partis.length - 1]
  if (last && !isPartiDone(last)) return session
  if (!canAddParti(session)) return session
  return {
    ...session,
    finished: false,
    partis: [...session.partis, newParti(session.handsPerParti)],
  }
}

/**
 * Oturumu bitirir; yalnızca bütün partiler bitmişken. Açılıp hiç el girilmemiş son parti
 * ("Sonraki parti"ye basılıp vazgeçilmiş) sayılmaz ve atılır.
 */
export function finishSession(session) {
  let partis = session.partis
  while (partis.length > 1 && partis[partis.length - 1].hands.length === 0) partis = partis.slice(0, -1)
  return partis.every(isPartiDone) ? { ...session, partis, finished: true } : session
}

/** Oturum şu an bitirilebilir mi (finishSession bir şey yapar mı). */
export const canFinishSession = (session) => !session.finished && finishSession(session).finished

/** Üzerinde oynanan parti: bitmemiş ilk parti, yoksa sonuncusu. */
export function activeParti(session) {
  return session.partis.find((p) => !isPartiDone(p)) || session.partis[session.partis.length - 1]
}

export { isSessionDone }

// ---- Kalıcılık ----

/** Eski sürümde kaydedilmiş oturumu güncel biçime çevirir; puanlar değişmez. */
export function migrateSession(s) {
  if (!s || typeof s !== 'object' || s.version === VERSION) return s
  if (s.version !== 1 || !Array.isArray(s.partis)) return s
  const { partiCount, ...rest } = s
  return {
    ...rest,
    version: VERSION,
    finished: !!s.finished,
    partis: s.partis.map((p) => ({
      ...p,
      hands: (p.hands || []).map((h) => ({
        ...h,
        entries: Object.fromEntries(
          Object.entries(h.entries || {}).map(([id, e]) => [id, normalizeEntry(e)]),
        ),
      })),
    })),
  }
}

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * Kayıt, ekranın ve puan hesabının güvenle kullanabileceği biçimde mi. Sunucu denetiminden
 * (wire.js) farkı: sayı sınırlarına bakmaz, yalnızca biçime bakar; böylece cihazda duran hiçbir
 * gerçek oyun reddedilmez, ama bozulmuş bir kayıt uygulamayı her açılışta çökertemez.
 */
export function isSoundSession(s) {
  if (!isObject(s) || s.version !== VERSION) return false
  if (s.mode !== 'single' && s.mode !== 'team') return false
  if (typeof s.id !== 'string' || !s.id) return false
  if (typeof s.createdAt !== 'string' || Number.isNaN(Date.parse(s.createdAt))) return false
  if (!Number.isInteger(s.handsPerParti) || s.handsPerParti < 1) return false
  if (!Array.isArray(s.players) || s.players.length !== PLAYER_COUNT) return false
  const ids = s.players.map((p) => (isObject(p) ? p.id : null))
  if (!s.players.every((p, i) => isObject(p) && p.id === `o${i + 1}` && typeof p.name === 'string')) return false
  if (s.mode === 'team') {
    if (!Array.isArray(s.teams) || s.teams.length !== 2) return false
    if (!s.teams.every((t) => Array.isArray(t) && t.length === 2 && t.every((id) => ids.includes(id)))) return false
    if (new Set(s.teams.flat()).size !== PLAYER_COUNT) return false
  } else if (s.teams !== null && s.teams !== undefined) return false
  if (!Array.isArray(s.partis) || s.partis.length < 1) return false
  return s.partis.every(
    (p) =>
      isObject(p) &&
      typeof p.id === 'string' &&
      Number.isInteger(p.target) &&
      p.target >= 1 &&
      Array.isArray(p.hands) &&
      p.hands.every(
        (h) =>
          isObject(h) &&
          typeof h.id === 'string' &&
          isObject(h.entries) &&
          ids.every((id) => {
            // Eksik kayıt sıfır sayılır (eski sürümden gelen ellerde olabilir); var olan kayıt sayı taşımalı.
            const e = h.entries[id]
            if (e === undefined) return true
            return isObject(e) && Number.isInteger(e.kalan) && Array.isArray(e.cezalar) && e.cezalar.every(Number.isInteger)
          }),
      ),
  )
}

/** Okunamayan oyun kaydının saklandığı yer: kayıt silinmez, yalnızca yoldan çekilir. */
export const BROKEN_KEY = 'yazgec.bozuk'

export function loadSession(storage) {
  let raw = null
  try {
    raw = storage.getItem(SESSION_KEY)
    if (!raw) return null
    const s = migrateSession(JSON.parse(raw))
    if (isSoundSession(s)) return s
  } catch {
    // aşağıda ele alınır
  }
  // Kayıt okunamıyor: uygulama kurulum ekranıyla açılır. Kayıt atılmaz, ayrı bir yere alınır.
  try {
    if (raw) storage.setItem(BROKEN_KEY, raw)
  } catch {
    // yok sayılır
  }
  return null
}

/**
 * Açık oyunu kapatır (hata ekranındaki "Açık oyunu kapat"): kayıt BROKEN_KEY altına alınır ve
 * uygulama kurulum ekranıyla açılır. Geçmiş, paylaşım kayıtları ve tema değişmez.
 */
export function closeOpenGame(storage) {
  try {
    const raw = storage.getItem(SESSION_KEY)
    if (raw) storage.setItem(BROKEN_KEY, raw)
    storage.removeItem(SESSION_KEY)
    storage.removeItem(PREFS_KEY)
  } catch {
    // Depolama kapalı: yapacak bir şey yok.
  }
}

export function saveSession(storage, session) {
  try {
    if (session) storage.setItem(SESSION_KEY, JSON.stringify(session))
    else storage.removeItem(SESSION_KEY)
  } catch {
    // Depolama dolu ya da kapalı: oyun bellekte devam eder.
  }
}

export function loadPrefs(storage) {
  try {
    const p = JSON.parse(storage.getItem(PREFS_KEY) || 'null')
    if (!p || typeof p !== 'object') return null
    // İsimler metin olmalı; bozuk kayıt kurulum ekranını çökertmesin.
    const names = Array.isArray(p.names) ? p.names.map((n) => (typeof n === 'string' ? n : '')) : []
    return { ...p, names }
  } catch {
    return null
  }
}

export function savePrefs(storage, prefs) {
  try {
    storage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // yok sayılır
  }
}
