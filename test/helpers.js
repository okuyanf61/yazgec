// Testler için yardımcılar: gerçek SQLite üstünde D1 arayüzü ve örnek oturum.
import { openD1 } from '../server/d1.js'
import { createSession, addHand } from '../src/lib/session.js'

/**
 * Göç dosyalarındaki şemayı bellekteki bir SQLite'a kurar. D1 arayüzü, kendi sunucuda çalışırken
 * kullanılan adaptörün aynısıdır (server/d1.js).
 */
export function fakeD1({ skip = [] } = {}) {
  return openD1(':memory:', { migrationsDir: new URL('../migrations/', import.meta.url), skip })
}

export const entry = (kalan, cezalar = [], rekor = false) => ({ kalan, cezalar, rekor })

export function sampleSession({ mode = 'single', hands = 1 } = {}) {
  let s = createSession({
    mode,
    names: ['Ali', 'Veli', 'Can', 'Ece'],
    teamOf: [0, 1, 0, 1],
    handsPerParti: 9,
  })
  for (let i = 0; i < hands; i++) {
    s = addHand(s, s.partis[0].id, {
      o1: entry(-101),
      o2: entry(40, [101]),
      o3: entry(mode === 'team' ? 0 : 25),
      o4: entry(202, [], true),
    })
  }
  return s
}

export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }
}
