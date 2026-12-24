import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, createSyncer, retryDelay, RETRY_STEPS } from '../src/lib/sync.js'
import { loadShares, newShareId, newShareKey, shareIdFromPath, SHARES_KEY } from '../src/lib/share.js'
import { handleApi } from '../worker/api.js'
import { careerStats, describeSession, loadHistory, removeFromHistory, resultText, saveHistory, upsertHistory, HISTORY_MAX } from '../src/lib/history.js'
import { cleanSession, tryCleanSession, wireBytes, ID_PATTERN, KEY_PATTERN, MAX_BODY_BYTES, MAX_CEZA_PER_ENTRY, MAX_HANDS, MAX_PARTIS } from '../src/lib/wire.js'
import { addHand, createSession, finishSession, endPartiEarly, extendParti, startNextParti, saveSession, loadSession, loadPrefs } from '../src/lib/session.js'
import { validateHand, CEZA_ADET_MAX } from '../src/lib/scoring.js'
import { hashTarget } from '../src/lib/router.js'
import { entry, fakeD1, memoryStorage, sampleSession } from './helpers.js'

/** Elle ilerletilen zamanlayıcı. */
function manualTimers() {
  let pending = null
  return {
    setTimer: (fn, ms) => (pending = { fn, ms }),
    clearTimer: () => (pending = null),
    get delay() {
      return pending?.ms ?? null
    },
    async fire() {
      const p = pending
      pending = null
      p.fn()
      await settle()
    },
  }
}
// Sahte ağdaki isteğin (SQLite ve özet hesabı dahil) bitmesi için kısa bekleme.
const settle = () => new Promise((r) => setTimeout(r, 40))

/** Gerçek API koduna bağlı sahte ağ; `down` ya da `respond` ile kesinti taklit edilir. */
function network() {
  const env = { DB: fakeD1() }
  const net = {
    env,
    down: false,
    respond: null,
    calls: [],
    fetchFn: async (path, init) => {
      net.calls.push(JSON.parse(init.body).rev)
      if (net.down) throw new TypeError('Failed to fetch')
      if (net.respond) return net.respond()
      return handleApi(new Request(`https://yazgec.test${path}`, init), env)
    },
    async stored(id) {
      const res = await handleApi(new Request(`https://yazgec.test/api/oyun/${id}`), env)
      return res.status === 200 ? res.json() : null
    },
  }
  return net
}

function rig(session = sampleSession()) {
  const net = network()
  const timers = manualTimers()
  const storage = memoryStorage()
  const state = { session }
  const clock = { t: 1_000_000 }
  const syncer = createSyncer({
    now: () => clock.t,
    storage,
    fetchFn: net.fetchFn,
    getSession: (sid) => (sid === state.session.id ? state.session : null),
    ...timers,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  const change = () => {
    state.session = addHand(state.session, state.session.partis[0].id, {
      o1: entry(10), o2: entry(20), o3: entry(30), o4: entry(-101),
    })
    syncer.touch(state.session.id)
  }
  return { net, timers, storage, state, syncer, change, clock, sid: session.id }
}

test('kimlik ve anahtar tahmin edilemez biçimde üretilir', () => {
  const ids = new Set(Array.from({ length: 200 }, () => newShareId()))
  assert.equal(ids.size, 200)
  for (const id of ids) assert.match(id, ID_PATTERN)
  assert.match(newShareKey(), KEY_PATTERN)
  assert.notEqual(newShareKey(), newShareKey())
})

test('paylaşım linkinden kimlik okunur', () => {
  const id = newShareId()
  assert.equal(shareIdFromPath(`/oyun/${id}`), id)
  assert.equal(shareIdFromPath(`/oyun/${id}/`), id)
  assert.equal(shareIdFromPath('/oyun/kisa'), null)
  assert.equal(shareIdFromPath('/'), null)
})

test('paylaşıma açılan oturum sunucuya gider, link anahtarı içermez', async () => {
  const { net, syncer, sid, storage } = rig()
  const share = syncer.activate(sid)
  await settle()
  assert.equal(syncer.statusOf(sid), 'synced')
  assert.equal((await net.stored(share.id)).rev, 1)
  assert.ok(!share.id.includes(share.key))
  assert.equal(loadShares(storage)[sid].sent, 1)
  // Aynı oturum yeniden açılınca link değişmez.
  assert.equal(syncer.activate(sid).id, share.id)
})

test('paylaşılmayan oturum hiç gönderilmez', async () => {
  const { net, syncer, sid, change } = rig()
  change()
  await settle()
  assert.equal(net.calls.length, 0)
  assert.equal(syncer.statusOf(sid), null)
})

test('değişiklikler kısa beklemeyle tek istekte gider', async () => {
  const { net, syncer, sid, change, timers } = rig()
  const share = syncer.activate(sid)
  await settle()
  change()
  change()
  change()
  assert.equal(net.calls.length, 1)
  await timers.fire()
  assert.deepEqual(net.calls, [1, 4])
  assert.equal((await net.stored(share.id)).session.partis[0].hands.length, 4)
  assert.equal(syncer.statusOf(sid), 'synced')
})

test('sunucuya ulaşılamazken oyun sürer, bağlantı gelince son hal gönderilir', async () => {
  const { net, syncer, sid, change, timers, state } = rig()
  const share = syncer.activate(sid)
  await settle()

  net.down = true
  change()
  await timers.fire()
  assert.equal(syncer.statusOf(sid), 'waiting')
  assert.equal(timers.delay, RETRY_STEPS[0])
  change()
  await timers.fire()
  assert.equal(syncer.statusOf(sid), 'waiting')
  assert.equal(state.session.partis[0].hands.length, 3) // cihazdaki oyun eksiksiz
  assert.equal((await net.stored(share.id)).session.partis[0].hands.length, 1)

  net.down = false
  syncer.flush()
  await settle()
  assert.equal(syncer.statusOf(sid), 'synced')
  assert.equal((await net.stored(share.id)).session.partis[0].hands.length, 3)
})

test('yeniden denemeler seyrekleşir ve kendiliğinden sürer', async () => {
  const { net, syncer, sid, timers } = rig()
  net.down = true
  syncer.activate(sid)
  await settle()
  assert.equal(timers.delay, RETRY_STEPS[0])
  await timers.fire()
  assert.equal(timers.delay, RETRY_STEPS[1])
  await timers.fire()
  assert.equal(timers.delay, RETRY_STEPS[2])
  net.down = false
  await timers.fire()
  assert.equal(syncer.statusOf(sid), 'synced')
  assert.equal(timers.delay, null)
})

test('bekleyen değişiklik sayfa yeniden açılınca gönderilir', async () => {
  const first = rig()
  first.net.down = true
  first.syncer.activate(first.sid)
  await settle()
  first.syncer.stop()

  // Yeni sayfa: aynı depolama, çalışan sunucu.
  const net = network()
  const syncer = createSyncer({
    storage: first.storage,
    fetchFn: net.fetchFn,
    getSession: () => first.state.session,
    ...manualTimers(),
  })
  assert.equal(syncer.statusOf(first.sid), 'sending')
  syncer.flush()
  await settle()
  assert.equal(syncer.statusOf(first.sid), 'synced')
  assert.equal((await net.stored(syncer.shareOf(first.sid).id)).rev, 1)
})

test('cihazdaki sürüm sunucunun gerisinde kaldıysa değişiklik yutulmaz: sunucunun sürümünü geçip yeniden gönderir', async () => {
  // Ör. paylaşım kaydı depolamaya yazılamadı ve sayfa yenilendi: cihaz 3. sürümde, sunucu 7. sürümde.
  const first = rig()
  first.syncer.activate(first.sid)
  await settle()
  const share = first.syncer.shareOf(first.sid)
  for (let rev = 2; rev <= 7; rev++) {
    await first.net.fetchFn(`/api/oyun/${share.id}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${share.key}` },
      body: JSON.stringify({ rev, session: first.state.session }),
    })
  }
  first.syncer.stop()

  const changed = addHand(first.state.session, first.state.session.partis[0].id, {
    o1: entry(10), o2: entry(20), o3: entry(30), o4: entry(-101),
  })
  const storage = memoryStorage({ [SHARES_KEY]: JSON.stringify({ [first.sid]: { ...share, rev: 3, sent: 2 } }) })
  const syncer = createSyncer({ storage, fetchFn: first.net.fetchFn, getSession: () => changed, ...manualTimers() })
  syncer.flush()
  await settle()

  assert.equal(syncer.statusOf(first.sid), 'synced')
  const stored = await first.net.stored(share.id)
  assert.equal(stored.rev, 8)
  assert.deepEqual(stored.session, changed)
  assert.deepEqual(loadShares(storage)[first.sid], { ...share, rev: 8, sent: 8 })
})

test('limit beklemeye alır, Retry-After dikkate alınır', async () => {
  const { net, syncer, sid, timers } = rig()
  net.respond = () =>
    new Response('{"error":"limit"}', { status: 429, headers: { 'retry-after': '3600' } })
  syncer.activate(sid)
  await settle()
  assert.equal(syncer.statusOf(sid), 'waiting')
  assert.equal(timers.delay, 3_600_000)

})

test('sunucu bekle dediyse süre dolana kadar istek atılmaz, sonra son hal gider', async () => {
  const { net, syncer, sid, timers, change, clock } = rig()
  net.respond = () =>
    new Response('{"error":"limit"}', { status: 429, headers: { 'retry-after': '120' } })
  syncer.activate(sid)
  await settle()
  assert.equal(net.calls.length, 1)
  change()
  change()
  syncer.flush()
  await settle()
  assert.equal(net.calls.length, 1)
  assert.equal(timers.delay, 120_000)

  net.respond = null
  clock.t += 120_000
  await timers.fire()
  assert.deepEqual(net.calls, [1, 3])
  assert.equal(syncer.statusOf(sid), 'synced')
})

test('sunucu hatası beklemeye alır; yeni değişiklik yeniden denetir', async () => {
  const { net, syncer, sid, timers, change } = rig()
  net.respond = () => new Response('<html>hata</html>', { status: 500 })
  syncer.activate(sid)
  await settle()
  assert.equal(syncer.statusOf(sid), 'waiting')
  change()
  await timers.fire()
  assert.equal(net.calls.length, 2)
  assert.equal(syncer.statusOf(sid), 'waiting')
})

test('paylaşım sunucuda kapalıysa durum "off" olur ve oyun etkilenmez', async () => {
  const { net, syncer, sid, change, state, timers, clock } = rig()
  net.env.DB = undefined
  syncer.activate(sid)
  await settle()
  assert.equal(syncer.statusOf(sid), 'off')
  assert.equal(timers.delay, 600_000)

  // Kapalıyken girilen eller cihazda kalır ve sunucuya istek yağdırmaz.
  change()
  change()
  syncer.flush()
  await settle()
  assert.equal(state.session.partis[0].hands.length, 3)
  assert.equal(net.calls.length, 1)
  assert.equal(timers.delay, 600_000)

  // Veritabanı bağlanınca bir sonraki denemede oyun kendiliğinden yüklenir.
  net.env.DB = fakeD1()
  clock.t += 600_000
  await timers.fire()
  assert.equal(syncer.statusOf(sid), 'synced')
  assert.equal((await net.stored(syncer.shareOf(sid).id)).session.partis[0].hands.length, 3)
})

test('anahtar reddedilirse denemeyi bırakır', async () => {
  const { net, syncer, sid, change, timers } = rig()
  net.respond = () => new Response('{"error":"yetkisiz"}', { status: 403 })
  syncer.activate(sid)
  await settle()
  assert.equal(syncer.statusOf(sid), 'rejected')
  assert.equal(timers.delay, null)
  const before = net.calls.length
  change()
  await timers.fire()
  assert.equal(net.calls.length, before)
})

test('yanıt sınıfları', () => {
  assert.equal(classify(200), 'ok')
  assert.equal(classify(201), 'ok')
  assert.equal(classify(403), 'rejected')
  assert.equal(classify(400), 'invalid')
  assert.equal(classify(503, 'kapali'), 'off')
  assert.equal(classify(503, 'gecici'), 'retry')
  assert.equal(classify(429), 'retry')
  assert.equal(retryDelay(99), RETRY_STEPS.at(-1))
  assert.equal(retryDelay(0, 99999), 3_600_000)
})

test('bozuk paylaşım kaydı yok sayılır', () => {
  const storage = memoryStorage({ [SHARES_KEY]: JSON.stringify({ s1: { id: 'x', key: 'y' }, s2: 5 }) })
  assert.deepEqual(loadShares(storage), {})
  assert.deepEqual(loadShares(memoryStorage({ [SHARES_KEY]: '{bozuk' })), {})
})

// ---- Doğrulama ----

test('bozuk tercih kaydı kurulum ekranını çökertmez: metin olmayan isimler boş sayılır', () => {
  const load = (value) => loadPrefs(memoryStorage({ 'yazgec.prefs': JSON.stringify(value) }))
  assert.deepEqual(load({ mode: 'team', names: ['Ali', 5, {}, null] }).names, ['Ali', '', '', ''])
  assert.deepEqual(load({ names: 'abcd' }).names, [])
  assert.deepEqual(load({ names: ['Ali', 'Veli', 'Can', 'Ece'], handsPerParti: 11 }), { names: ['Ali', 'Veli', 'Can', 'Ece'], handsPerParti: 11 })
  assert.equal(load('x'), null)
})

test('adresteki bölüm adı bozuksa (ör. /kurallar#%) hata fırlamaz', () => {
  assert.equal(hashTarget('#ceza'), 'ceza')
  assert.equal(hashTarget('#%C3%A7ift'), 'çift')
  assert.equal(hashTarget('#%'), '')
  assert.equal(hashTarget('#%E0'), '')
  assert.equal(hashTarget(''), '')
})

test('cleanSession geçerli oturumu aynen korur, yerel kayıtla uyumludur', () => {
  for (const mode of ['single', 'team']) {
    const s = sampleSession({ mode, hands: 3 })
    assert.deepEqual(cleanSession(s), s)
  }
  const storage = memoryStorage()
  const s = sampleSession()
  saveSession(storage, s)
  assert.deepEqual(cleanSession(loadSession(storage)), s)
})

test('cleanSession bozuk veriyi reddeder', () => {
  const s = sampleSession()
  assert.equal(tryCleanSession(null), null)
  assert.equal(tryCleanSession({ ...s, version: 1 }), null)
  assert.equal(tryCleanSession({ ...s, mode: 'team' }), null)
  assert.equal(tryCleanSession({ ...s, partis: [] }), null)
  assert.equal(tryCleanSession({ ...s, players: s.players.map((p) => ({ ...p, name: ' ' })) }), null)
  const badEntry = structuredClone(s)
  badEntry.partis[0].hands[0].entries.o1.kalan = '<b>'
  assert.equal(tryCleanSession(badEntry), null)
  const many = { ...s, partis: Array.from({ length: 41 }, () => s.partis[0]) }
  assert.equal(tryCleanSession(many), null)
})

// ---- Geçmiş ----

const finished = (s) => finishSession(endPartiEarly(s, s.partis[0].id))

test('geçmiş: eli olan oturum yazılır, güncellenir, silinir', () => {
  const empty = sampleSession({ hands: 0 })
  assert.deepEqual(upsertHistory([], empty), [])

  const a = sampleSession()
  let h = upsertHistory([], a, 1)
  h = upsertHistory(h, addHand(a, a.partis[0].id, a.partis[0].hands[0].entries), 2)
  assert.equal(h.length, 1)
  assert.equal(h[0].session.partis[0].hands.length, 2)
  assert.equal(h[0].updatedAt, 2)

  const storage = memoryStorage()
  saveHistory(storage, h)
  assert.deepEqual(loadHistory(storage), h)
  assert.deepEqual(removeFromHistory(h, a.id), [])
})

test('geçmiş: en yeni başta, sınır aşılınca en eski düşer, bozuk kayıt atlanır', () => {
  let h = []
  for (let i = 0; i < HISTORY_MAX + 3; i++) {
    const s = { ...sampleSession(), id: `s${i}`, createdAt: new Date(2026, 0, 1 + i).toISOString() }
    h = upsertHistory(h, s)
  }
  assert.equal(h.length, HISTORY_MAX)
  assert.equal(h[0].session.id, `s${HISTORY_MAX + 2}`)
  assert.ok(!h.some((x) => x.session.id === 's0'))

  const storage = memoryStorage()
  saveHistory(storage, [...h.slice(0, 2), { session: { bozuk: true } }, null])
  assert.equal(loadHistory(storage).length, 2)
})

test('geçmiş özeti ve paylaşım metni', () => {
  const live = sampleSession()
  assert.equal(describeSession(live).done, false)
  assert.match(resultText(live), /canlı skor/)

  const done = finished(sampleSession())
  const d = describeSession(done)
  assert.equal(d.done, true)
  assert.equal(d.rows[0].name, 'Ali')
  assert.equal(d.rows[0].champion, true)
  assert.equal(d.rows[0].total, -101)
  assert.match(resultText(done), /Şampiyon: Ali/)

  const team = finished(sampleSession({ mode: 'team' }))
  assert.match(resultText(team), /Şampiyon: Ali & Can/)
})

test('oyuncu istatistiği oturumları isimle birleştirir', () => {
  const one = finished(sampleSession())
  const two = createSession({ mode: 'single', names: ['ALİ', 'Zed', 'Can', 'Ece'], teamOf: [0, 1, 0, 1], handsPerParti: 9 })
  const twoPlayed = addHand(two, two.partis[0].id, {
    o1: entry(50, [101, 70]), o2: entry(-202), o3: entry(5), o4: entry(9),
  })
  const stats = careerStats([one, twoPlayed, sampleSession({ hands: 0 })])
  const ali = stats.find((r) => r.name === 'Ali')
  assert.equal(ali.sessions, 2)
  assert.equal(ali.finishedSessions, 1)
  assert.equal(ali.championships, 1)
  assert.equal(ali.partiWins, 1)
  assert.equal(ali.hands, 2)
  assert.equal(ali.total, -101 + 221)
  assert.equal(ali.avg, 60)
  assert.equal(ali.finishes, 1)
  assert.equal(ali.cezaCount, 2)
  assert.equal(stats.find((r) => r.name === 'Ece').rekor, 1)
  assert.equal(stats.find((r) => r.name === 'Zed').finishes, 1)
  assert.equal(stats[0].sessions, 2)
})

test('uzun bekleme aralığındayken yeni el hemen, bağlantı gelince de beklemeden gönderilir', async () => {
  const { net, syncer, sid, change, timers } = rig()
  const share = syncer.activate(sid)
  await settle()

  // Uçak modu: denemeler seyrekleşerek sürer.
  net.down = true
  change()
  await timers.fire()
  await timers.fire()
  await timers.fire()
  await timers.fire()
  assert.ok(timers.delay >= RETRY_STEPS[3], 'uzun aralığa çıkmış olmalı')

  // Yeni el: uzun aralık beklenmez, hemen denenir.
  change()
  assert.ok(timers.delay < 1_000, `yeni değişiklik hemen denenmeli (${timers.delay} ms)`)
  await timers.fire()
  assert.equal(timers.delay, RETRY_STEPS[0], 'geri çekilme baştan başlar')

  // Bağlantı geldi: zamanlayıcı beklenmeden son hal gider.
  net.down = false
  syncer.flush()
  await settle()
  assert.equal(syncer.statusOf(sid), 'synced')
  assert.equal((await net.stored(share.id)).session.partis[0].hands.length, 3)
})

/** `partis` parti, her biri `hands` el: cezalı, uzun adlı, eşli bir oyun. */
function longSession(partis, hands) {
  let s = createSession({ mode: 'team', names: ['Abdurrahman1', 'Muhammedali', 'Süleymancan', 'Nurettinbey'], teamOf: [0, 1, 0, 1], handsPerParti: hands })
  for (let p = 0; p < partis; p++) {
    if (p > 0) s = startNextParti(s)
    const parti = s.partis[s.partis.length - 1]
    for (let h = 0; h < hands; h++) {
      s = addHand(s, parti.id, {
        o1: { kalan: -101, cezalar: [101], rekor: true, cift: true, okey: true },
        o2: { kalan: 187, cezalar: [101, 50], rekor: false, cift: true, ciftCeza: true },
        o3: { kalan: 0, cezalar: [101], rekor: false },
        o4: { kalan: 202, cezalar: [101, 101], rekor: true },
      })
    }
  }
  return s
}

test('gövde sınırı 32 KB: olağan uzun oyun sığar', () => {
  assert.equal(MAX_BODY_BYTES, 32 * 1024)
  assert.ok(wireBytes(1, longSession(5, 13)) < MAX_BODY_BYTES * 0.7)
  assert.ok(wireBytes(1, longSession(20, 13)) > MAX_BODY_BYTES)
})

test('sınırı aşan oyun gönderilmez, durum "too_big" olur; oyun cihazda ve Geçmiş\'te durur', async () => {
  const big = longSession(20, 13)
  const { net, syncer, sid, storage } = rig(big)
  syncer.activate(sid)
  await settle()
  assert.equal(syncer.statusOf(sid), 'too_big')
  assert.equal(net.calls.length, 0)

  saveSession(storage, big)
  assert.deepEqual(loadSession(storage), big)
  saveHistory(storage, upsertHistory([], big))
  assert.equal(loadHistory(storage).length, 1)
})

test('sunucu 413 derse de durum "too_big" olur', () => {
  assert.equal(classify(413, 'cok_buyuk'), 'too_big')
})

test('uygulamanın izin verdiği sınırlar sunucununkilerle aynı: parti, el ve ceza sayısı', () => {
  assert.equal(CEZA_ADET_MAX, MAX_CEZA_PER_ENTRY)
  // Parti sayısı sınırda: yeni parti açılmaz.
  let s = createSession({ mode: 'single', names: ['A', 'B', 'C', 'D'], teamOf: [0, 1, 0, 1], handsPerParti: 1 })
  const hand = { o1: entry(-101), o2: entry(1), o3: entry(2), o4: entry(3) }
  for (let i = 0; i < MAX_PARTIS + 3; i++) {
    s = addHand(s, s.partis[s.partis.length - 1].id, hand)
    s = startNextParti(s)
  }
  assert.equal(s.partis.length, MAX_PARTIS)
  assert.ok(tryCleanSession(s))

  // El sayısı sınırda: partiye el eklenmez.
  let t = createSession({ mode: 'single', names: ['A', 'B', 'C', 'D'], teamOf: [0, 1, 0, 1], handsPerParti: 1 })
  for (let i = 0; i < MAX_HANDS + 3; i++) {
    const parti = t.partis[0]
    if (parti.hands.length < parti.target) t = addHand(t, parti.id, hand)
    t = extendParti(t, parti.id)
  }
  assert.equal(t.partis[0].hands.length, MAX_HANDS)
  assert.equal(t.partis[0].target, MAX_HANDS)
  assert.ok(tryCleanSession(t))

  // Bir oyuncuya bir elde en çok CEZA_ADET_MAX ceza yazılır.
  const players = t.players
  const draft = (n) => ({ o1: { kalan: '-101', cezalar: [] }, o2: { kalan: '5', cezalar: Array(n).fill(101) }, o3: { kalan: '5', cezalar: [] }, o4: { kalan: '5', cezalar: [] } })
  assert.equal(validateHand(draft(CEZA_ADET_MAX), players).errors.length, 0)
  assert.match(validateHand(draft(CEZA_ADET_MAX + 1), players).errors.join(' '), /en fazla 20 ceza/)
})
