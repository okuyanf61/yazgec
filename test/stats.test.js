import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleApi, VIEW_SAMPLE } from '../worker/api.js'
import { newShareId, newShareKey } from '../src/lib/share.js'
import { fakeD1, sampleSession } from './helpers.js'

const NOW = Date.parse('2026-12-23T10:00:00Z')

async function sharedGame() {
  const env = { DB: fakeD1() }
  const id = newShareId()
  const res = await handleApi(
    new Request(`https://yazgec.test/api/oyun/${id}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${newShareKey()}`, 'cf-connecting-ip': '1.2.3.4' },
      body: JSON.stringify({ rev: 1, session: sampleSession() }),
    }),
    env,
    { now: NOW },
  )
  assert.equal(res.status, 201)
  return { env, id }
}

test('izleme sayacı örneklenir: on açılışta bir yazılır ve onar artar', async () => {
  const { env, id } = await sharedGame()
  assert.equal(VIEW_SAMPLE, 10)
  // Zar sırayla 0, 0.1, …, 0.9 gelir: on açılıştan yalnızca biri yazar.
  let i = 0
  const random = () => (i++ % 10) / 10
  let writes = 0
  const db = { ...env.DB, prepare: (sql) => (sql.includes('daily_stats') && (writes += 1), env.DB.prepare(sql)) }
  for (let k = 0; k < 30; k++) {
    const res = await handleApi(new Request(`https://yazgec.test/api/oyun/${id}`), { DB: db }, { now: NOW, random })
    assert.equal(res.status, 200)
  }
  assert.equal(writes, 3)
  assert.equal(env.DB.sqlite.prepare("SELECT n FROM daily_stats WHERE key = 'izleme'").get().n, 30)
})

test('izleme sayacı: sürümsüz GET bir açılış sayılır, yoklamalar sayılmaz', async () => {
  const { env, id } = await sharedGame()
  // Zar hep "yaz" der: hangi isteklerin sayıldığı görülür.
  const always = { now: NOW, random: () => 0 }
  const get = (headers = {}) => handleApi(new Request(`https://yazgec.test/api/oyun/${id}`, { headers }), env, always)
  assert.equal((await get()).status, 200)
  assert.equal((await get()).status, 200)
  assert.equal((await get({ 'if-none-match': '"1"' })).status, 304)
  assert.equal((await get({ 'if-none-match': '"0"' })).status, 200)
  // Yeni istemcinin yoklamaları (?rev) da açılış sayılmaz: ne değişmemişken ne değişmişken.
  const poll = (rev) => handleApi(new Request(`https://yazgec.test/api/oyun/${id}?rev=${rev}`), env, always)
  assert.equal((await poll(1)).status, 204)
  assert.equal((await poll(0)).status, 200)
  const missing = await handleApi(new Request(`https://yazgec.test/api/oyun/${newShareId()}`), env, { now: NOW })
  assert.equal(missing.status, 404)

  const rows = env.DB.sqlite.prepare('SELECT day, key, n FROM daily_stats').all()
  assert.deepEqual(rows.map((r) => ({ ...r })), [{ day: '2026-12-23', key: 'izleme', n: 2 * VIEW_SAMPLE }])
})

test('sayaç tablosu henüz yoksa (göç uygulanmadıysa) skor yine okunur', async () => {
  const env = { DB: fakeD1({ skip: ['0002_stats.sql'] }) }
  const id = newShareId()
  await handleApi(
    new Request(`https://yazgec.test/api/oyun/${id}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${newShareKey()}` },
      body: JSON.stringify({ rev: 1, session: sampleSession() }),
    }),
    env,
    { now: NOW },
  )
  const res = await handleApi(new Request(`https://yazgec.test/api/oyun/${id}`), env, { now: NOW })
  assert.equal(res.status, 200)
  assert.equal((await res.json()).rev, 1)
})

test('ölçüm sorguları şemada çalışır', async () => {
  const { env, id } = await sharedGame()
  await handleApi(new Request(`https://yazgec.test/api/oyun/${id}`), env, { now: NOW, random: () => 0 })
  const sql = readFileSync(new URL('../tools/olcum.sql', import.meta.url), 'utf8')
  const [daily, total] = sql
    .split(';')
    .map((q) => q.replace(/--.*$/gm, '').trim())
    .filter(Boolean)
  // Sorgu "bugünden geriye 30 gün"e bakar; örnek oyun sabit bir tarihte, bu yüzden toplam sorgusu denenir.
  env.DB.sqlite.prepare(daily).all()
  assert.deepEqual({ ...env.DB.sqlite.prepare(total).get() }, { baslayan: 1, el_girilen: 1, biten: 0, izleme: VIEW_SAMPLE })
})
