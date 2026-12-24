// Paylaşım kayıtları: hangi oturum hangi linkle paylaşıldı ve sunucuya ne kadarı ulaştı.
//
// shares = { [sessionId]: { id, key, rev, sent } }
//   id    paylaşım linkindeki kimlik (tahmin edilemez)
//   key   yazma anahtarı; yalnızca bu cihazda durur, linkte yer almaz
//   rev   cihazdaki sürüm numarası (her değişiklikte artar)
//   sent  sunucunun onayladığı son sürüm; sent < rev ise gönderilecek değişiklik var

import { ID_ALPHABET, ID_LENGTH, ID_PATTERN, KEY_PATTERN } from './wire.js'

export const SHARES_KEY = 'yazgec.shares'

const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))

export function newShareId(bytes = randomBytes) {
  const limit = 256 - (256 % ID_ALPHABET.length)
  let out = ''
  while (out.length < ID_LENGTH) {
    for (const b of bytes(ID_LENGTH * 2)) {
      // Eşit olasılık için alfabeye tam bölünmeyen değerler atlanır.
      if (b < limit && out.length < ID_LENGTH) out += ID_ALPHABET[b % ID_ALPHABET.length]
    }
  }
  return out
}

export function newShareKey(bytes = randomBytes) {
  let bin = ''
  for (const b of bytes(32)) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const newShare = () => ({ id: newShareId(), key: newShareKey(), rev: 1, sent: 0 })

const isShare = (s) =>
  s &&
  typeof s === 'object' &&
  ID_PATTERN.test(s.id) &&
  KEY_PATTERN.test(s.key) &&
  Number.isInteger(s.rev) &&
  Number.isInteger(s.sent)

export function loadShares(storage) {
  try {
    const raw = JSON.parse(storage.getItem(SHARES_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return {}
    return Object.fromEntries(Object.entries(raw).filter(([, s]) => isShare(s)))
  } catch {
    return {}
  }
}

export function saveShares(storage, shares) {
  try {
    storage.setItem(SHARES_KEY, JSON.stringify(shares))
  } catch {
    // Depolama dolu ya da kapalı: paylaşım bu sayfa açıkken bellekten sürer.
  }
}

export const sharePath = (id) => `/oyun/${id}`
export const shareUrl = (origin, id) => `${origin}${sharePath(id)}`

/** Adres çubuğundaki yoldan paylaşım kimliği; yol bir paylaşım linki değilse null. */
export function shareIdFromPath(pathname) {
  const m = /^\/oyun\/([^/]+)\/?$/.exec(pathname)
  return m && ID_PATTERN.test(m[1]) ? m[1] : null
}
