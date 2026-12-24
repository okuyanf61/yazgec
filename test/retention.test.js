import test from 'node:test'
import assert from 'node:assert/strict'
import { handleApi } from '../worker/api.js'
import worker from '../worker/index.js'
import { cleanup, RETENTION_DAYS, STATS_DAYS, TOMBSTONE_DAYS } from '../worker/cleanup.js'
import { createSyncer } from '../src/lib/sync.js'
import { createWatcher } from '../src/lib/live.js'
import { newShareId, newShareKey, SHARES_KEY } from '../src/lib/share.js'
import { fakeD1, memoryStorage, sampleSession } from './helpers.js'

const DAY = 24 * 3600 * 1000
const NOW = Date.parse('2026-12-23T10:00:00Z')
const url = (id, q = '') => `https://yazgec.test/api/oyun/${id}${q}`
const put = (env, id, key, rev, session, now = NOW) =>
  handleApi(
    new Request(url(id), { method: 'PUT', headers: { authorization: `Bearer ${key}`, 'cf-connecting-ip': '1.2.3.4' }, body: JSON.stringify({ rev, session }) }),
    env,
    { now },
  )
const get = (env, id, now = NOW, q = '') => handleApi(new Request(url(id, q)), env, { now, random: () => 1 })

function setup() {
  return { env: { DB: fakeD1() }, id: newShareId(), key: newShareKey(), session: sampleSession() }
}

test('30 gün güncellenmeyen oyun kapanır: okuma 410, temizlik veriyi siler; yenisi durur', async () => {
  assert.equal(RETENTION_DAYS, 30)
  const { env, id, key, session } = setup()
  const fresh = newShareId()
  await put(env, id, key, 1, session)
  await put(env, fresh, key, 1, session, NOW + 20 * DAY)

  assert.equal((await get(env, id, NOW + 29 * DAY)).status, 200)
  // Temizlik henüz çalışmamış olsa da süre dolunca link kapanır.
  const later = NOW + 31 * DAY
  const closed = await get(env, id, later)
  assert.equal(closed.status, 410)
  assert.deepEqual(await closed.json(), { error: 'suresi_doldu' })
  assert.equal((await get(env, id, later, '?rev=1')).status, 410)

  assert.deepEqual(await cleanup(env.DB, later), { expired: 1, removed: 0 })
  const row = env.DB.sqlite.prepare('SELECT data, key_hash FROM games WHERE id = ?').get(id)
  assert.equal(row.data, '')
  assert.ok(!JSON.stringify({ ...row }).includes('Ali'))
  assert.equal((await get(env, id, later)).status, 410)
  assert.equal((await get(env, fresh, later)).status, 200)
  // İkinci çalıştırma aynı satırı yeniden yazmaz.
  assert.deepEqual(await cleanup(env.DB, later), { expired: 0, removed: 0 })
})

test('kapanan linkin kimliğini başkası sahiplenemez; sahibi aynı link ve anahtarla yeniden açar', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, 3, session)
  const later = NOW + 40 * DAY
  await cleanup(env.DB, later)

  // Linki bilen biri kendi anahtarıyla yazmayı dener: kimlik hâlâ asıl anahtara bağlıdır.
  const fake = { ...session, players: session.players.map((p) => ({ ...p, name: 'Sahte' })) }
  assert.equal((await put(env, id, newShareKey(), 99, fake, later)).status, 403)
  assert.equal((await get(env, id, later)).status, 410)

  // Sahibi: aynı sürümle gönderim yazmaz (yeniden paylaşım sürümü artırır), yeni sürüm oyunu geri getirir.
  assert.equal((await put(env, id, key, 3, session, later)).status, 200)
  assert.equal((await get(env, id, later)).status, 410)
  assert.equal((await put(env, id, key, 4, session, later)).status, 200)
  const back = await get(env, id, later)
  assert.equal(back.status, 200)
  assert.deepEqual((await back.json()).session, session)
})

test('kimlik kaydı bir yıl daha durur, sonra tümüyle silinir; sayaç tabloları da büyümez', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, 1, session)
  await handleApi(new Request(url(id)), env, { now: NOW, random: () => 0 })
  const almost = NOW + (RETENTION_DAYS + TOMBSTONE_DAYS - 1) * DAY
  await cleanup(env.DB, almost)
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM games').get().n, 1)
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM counters').get().n, 0)
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM daily_stats').get().n, 1)

  const gone = NOW + (RETENTION_DAYS + TOMBSTONE_DAYS + 1) * DAY
  assert.deepEqual(await cleanup(env.DB, gone), { expired: 0, removed: 1 })
  assert.equal((await get(env, id, gone)).status, 404)
  await cleanup(env.DB, NOW + (STATS_DAYS + 1) * DAY)
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM daily_stats').get().n, 0)
})

test('ölçüm tablosu yokken de temizlik çalışır; zamanlanmış çalışma temizliği başlatır', async () => {
  const env = { DB: fakeD1({ skip: ['0002_stats.sql'] }) }
  const id = newShareId()
  await put(env, id, newShareKey(), 1, sampleSession(), Date.now() - 31 * DAY)
  let waited = null
  await worker.scheduled({}, env, { waitUntil: (p) => (waited = p) })
  await waited
  assert.equal(env.DB.sqlite.prepare('SELECT data FROM games WHERE id = ?').get(id).data, '')
  // Veritabanı bağlı değilse sessizce geçer.
  await worker.scheduled({}, {}, {})
})

test('kapanan linkin sayfası genel önizlemeyle açılır, oyunun adlarını taşımaz', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, 1, session, Date.now() - 31 * DAY)
  await cleanup(env.DB)
  env.ASSETS = { fetch: async () => new Response('<title>x</title><meta property="og:title" content="x" />', { headers: { 'content-type': 'text/html' } }) }
  const html = await (await worker.fetch(new Request(`https://yazgec.test/oyun/${id}`), env, {})).text()
  assert.ok(html.includes('Canlı skor · Yazgeç'))
  assert.ok(!html.includes('Ali'))
})

test('sahibi paylaşım bölmesini açınca kapanmış link kendiliğinden yeniden açılır', async () => {
  const { env, id, key, session } = setup()
  let clock = NOW
  const fetchFn = (path, init) => handleApi(new Request(`https://yazgec.test${path}`, init), env, { now: clock, random: () => 1 })
  await put(env, id, key, 5, session)
  const storage = memoryStorage({ [SHARES_KEY]: JSON.stringify({ [session.id]: { id, key, rev: 5, sent: 5 } }) })
  const syncer = createSyncer({ storage, fetchFn, getSession: () => session, now: () => clock, setTimer: () => 0, clearTimer: () => {} })

  // Link açıkken sormak hiçbir şeyi değiştirmez.
  await syncer.verify(session.id)
  assert.equal(syncer.shareOf(session.id).rev, 5)

  clock = NOW + 45 * DAY
  await cleanup(env.DB, clock)
  assert.equal((await get(env, id, clock)).status, 410)
  await syncer.verify(session.id)
  assert.equal(syncer.statusOf(session.id), 'synced')
  assert.deepEqual(syncer.shareOf(session.id), { id, key, rev: 6, sent: 6 })
  const back = await get(env, id, clock)
  assert.equal(back.status, 200)
  assert.deepEqual((await back.json()).session, session)
})

test('izleyen ekran: kapanmış linkte durum "expired" olur ve yoklama durur', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, 1, session)
  await cleanup(env.DB, NOW + 31 * DAY)
  let calls = 0
  const timers = []
  const states = []
  const watcher = createWatcher({
    id,
    fetchFn: (path) => ((calls += 1), handleApi(new Request(`https://yazgec.test${path}`), env, { now: NOW + 31 * DAY, random: () => 1 })),
    onState: (s) => states.push(s.status),
    setTimer: (fn, ms) => timers.push(ms),
    clearTimer: () => {},
  })
  watcher.start()
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(watcher.state.status, 'expired')
  assert.equal(watcher.state.session, null)
  assert.equal(calls, 1)
  assert.deepEqual(timers, [])
  watcher.wake()
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(calls, 1)
})
