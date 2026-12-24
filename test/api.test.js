import test from 'node:test'
import assert from 'node:assert/strict'
import { etagMatches, handleApi, LIMITS, rateKey } from '../worker/api.js'
import worker from '../worker/index.js'
import { newShareId, newShareKey } from '../src/lib/share.js'
import { MAX_BODY_BYTES } from '../src/lib/wire.js'
import { fakeD1, sampleSession } from './helpers.js'
import { addHand, createSession } from '../src/lib/session.js'
import { validateHand } from '../src/lib/scoring.js'
import { tryCleanSession } from '../src/lib/wire.js'

const NOW = Date.parse('2026-12-23T10:00:00Z')
const url = (id) => `https://yazgec.test/api/oyun/${id}`

const put = (env, id, key, body, { ip = '1.2.3.4', now = NOW, raw } = {}) =>
  handleApi(
    new Request(url(id), {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        ...(key ? { authorization: `Bearer ${key}` } : {}),
        'cf-connecting-ip': ip,
      },
      body: raw ?? JSON.stringify(body),
    }),
    env,
    { now },
  )

const get = (env, id, headers = {}) => handleApi(new Request(url(id), { headers }), env, { now: NOW })

function setup() {
  return { env: { DB: fakeD1() }, id: newShareId(), key: newShareKey(), session: sampleSession() }
}

test('ilk PUT oyunu oluşturur, GET herkese açık okur', async () => {
  const { env, id, key, session } = setup()
  const created = await put(env, id, key, { rev: 1, session })
  assert.equal(created.status, 201)

  const res = await get(env, id)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('etag'), '"1"')
  const body = await res.json()
  assert.equal(body.rev, 1)
  assert.deepEqual(body.session, session)
})

test('anahtar sunucuda düz metin saklanmaz ve yanıtlarda yer almaz', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, { rev: 1, session })
  const row = env.DB.sqlite.prepare('SELECT * FROM games WHERE id = ?').get(id)
  assert.ok(!JSON.stringify(row).includes(key))
  assert.match(row.key_hash, /^[0-9a-f]{64}$/)
  assert.ok(!(await (await get(env, id)).text()).includes(key))
})

test('anahtarsız ya da yanlış anahtarlı yazma reddedilir, veri değişmez', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, { rev: 1, session })
  const changed = { ...session, players: session.players.map((p) => ({ ...p, name: 'Hile' })) }

  assert.equal((await put(env, id, null, { rev: 2, session: changed })).status, 401)
  assert.equal((await put(env, id, 'kisa', { rev: 2, session: changed })).status, 401)
  assert.equal((await put(env, id, newShareKey(), { rev: 2, session: changed })).status, 403)

  const body = await (await get(env, id)).json()
  assert.equal(body.rev, 1)
  assert.equal(body.session.players[0].name, 'Ali')
})

test('doğru anahtarla güncelleme sürümü ilerletir; eski sürüm yazmadan kabul edilir', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, { rev: 1, session })
  const two = sampleSession({ hands: 2 })
  assert.equal((await put(env, id, key, { rev: 5, session: two })).status, 200)
  assert.equal((await (await get(env, id)).json()).session.partis[0].hands.length, 2)

  // Geç kalan eski gönderim son hali ezmez.
  const late = await put(env, id, key, { rev: 3, session })
  assert.equal(late.status, 200)
  assert.equal((await late.json()).rev, 5)
  assert.equal((await (await get(env, id)).json()).session.partis[0].hands.length, 2)
})

test('değişiklik yoksa 304 döner', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, { rev: 7, session })
  const same = await get(env, id, { 'if-none-match': '"7"' })
  assert.equal(same.status, 304)
  assert.equal(await same.text(), '')
  assert.equal((await get(env, id, { 'if-none-match': '"6"' })).status, 200)
})

test('olmayan oyun ve bozuk kimlik 404 alır', async () => {
  const { env } = setup()
  assert.equal((await get(env, newShareId())).status, 404)
  assert.equal((await get(env, 'kisa')).status, 404)
  assert.equal((await handleApi(new Request('https://yazgec.test/api/baska'), env)).status, 404)
})

test('geçersiz gövde reddedilir', async () => {
  const { env, id, key, session } = setup()
  assert.equal((await put(env, id, key, null, { raw: '{bozuk' })).status, 400)
  assert.equal((await put(env, id, key, { rev: 0, session })).status, 400)
  assert.equal((await put(env, id, key, { rev: 1, session: { ...session, players: [] } })).status, 400)
  const longName = { ...session, players: session.players.map((p) => ({ ...p, name: 'x'.repeat(13) })) }
  assert.equal((await put(env, id, key, { rev: 1, session: longName })).status, 400)
  assert.equal((await get(env, id)).status, 404)
})

test('bilinmeyen alanlar saklanmaz', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, { rev: 1, session: { ...session, gizli: 'x'.repeat(1000), key } })
  const body = await (await get(env, id)).json()
  assert.equal(body.session.gizli, undefined)
  assert.equal(body.session.key, undefined)
})

test('büyük gövde 413 alır', async () => {
  const { env, id, key } = setup()
  const res = await put(env, id, key, null, { raw: 'x'.repeat(MAX_BODY_BYTES + 1) })
  assert.equal(res.status, 413)
})

test('bir IP günde sınırlı sayıda oyun oluşturabilir; ertesi gün sayaç sıfırlanır', async () => {
  const { env, key, session } = setup()
  for (let i = 0; i < LIMITS.createsPerIpDay; i++) {
    assert.equal((await put(env, newShareId(), key, { rev: 1, session })).status, 201)
  }
  const blocked = await put(env, newShareId(), key, { rev: 1, session })
  assert.equal(blocked.status, 429)
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM games').get().n, LIMITS.createsPerIpDay)

  // Başka IP etkilenmez.
  assert.equal((await put(env, newShareId(), key, { rev: 1, session }, { ip: '9.9.9.9' })).status, 201)

  const tomorrow = NOW + 24 * 3600 * 1000
  assert.equal((await put(env, newShareId(), key, { rev: 1, session }, { now: tomorrow })).status, 201)
  assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM counters WHERE day = '2026-12-23'").get().n, 0)
})

test('IPv6: aynı /64 ağındaki adresler tek adres sayılır', async () => {
  // Bir ev ya da telefon hattına koca bir /64 verilir; adres değiştirerek sınır aşılamamalı.
  assert.equal(rateKey('2001:db8:1:2::1'), rateKey('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'))
  assert.equal(rateKey('2001:DB8:1:2:a:b:c:d'), rateKey('2001:db8:1:2::'))
  assert.notEqual(rateKey('2001:db8:1:2::1'), rateKey('2001:db8:1:3::1'))
  assert.notEqual(rateKey('::1'), rateKey('1::'))
  assert.equal(rateKey('::ffff:1.2.3.4'), rateKey('1.2.3.4'))
  assert.notEqual(rateKey('1.2.3.4'), rateKey('1.2.3.5'))

  const { env, key, session } = setup()
  let created = 0
  for (let i = 0; i < LIMITS.createsPerIpDay + 20; i++) {
    const res = await put(env, newShareId(), key, { rev: 1, session }, { ip: `2001:db8:1:2::${i.toString(16)}` })
    if (res.status === 201) created += 1
  }
  assert.equal(created, LIMITS.createsPerIpDay)
  assert.equal((await put(env, newShareId(), key, { rev: 1, session }, { ip: '2001:db8:1:3::1' })).status, 201)
})

test('bir oyuna günlük yazma sınırı vardır', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, { rev: 1, session })
  env.DB.sqlite.prepare('UPDATE games SET write_count = ? WHERE id = ?').run(LIMITS.writesPerGameDay, id)
  assert.equal((await put(env, id, key, { rev: 2, session })).status, 429)
  const tomorrow = NOW + 24 * 3600 * 1000
  assert.equal((await put(env, id, key, { rev: 2, session }, { now: tomorrow })).status, 200)
})

test('veritabanı bağlı değilse API 503 verir, uygulama yolları çalışmaya devam eder', async () => {
  const { id, key, session } = setup()
  const off = await put({}, id, key, { rev: 1, session })
  assert.equal(off.status, 503)
  assert.equal((await off.json()).error, 'kapali')

  const env = { ASSETS: { fetch: async (req) => new Response(`index ${new URL(req.url).pathname}`) } }
  const page = await worker.fetch(new Request(`https://yazgec.test/oyun/${id}`), env)
  assert.equal(await page.text(), 'index /')
  assert.equal((await worker.fetch(new Request(url(id)), env)).status, 503)
  assert.equal((await worker.fetch(new Request('https://yazgec.test/assets/x.js'), env)).status, 404)
})

test('veritabanı hata verirse 503 döner', async () => {
  const { id, key, session } = setup()
  const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => { throw new Error('no such table') } }) }) } }
  const res = await put(env, id, key, { rev: 1, session })
  assert.equal(res.status, 503)
  assert.equal((await res.json()).error, 'gecici')
})

test('desteklenmeyen yöntem 405 alır', async () => {
  const { env, id } = setup()
  const res = await handleApi(new Request(url(id), { method: 'DELETE' }), env)
  assert.equal(res.status, 405)
})

test('değişmediyse kısa yanıt: yeni istemci ?rev ile 204, eski istemci If-None-Match ile 304', async () => {
  const { env, id, key, session } = setup()
  await put(env, id, key, { rev: 1, session })
  await put(env, id, key, { rev: 2, session })
  const ask = (query = '', headers = {}) =>
    handleApi(new Request(`${url(id)}${query}`, { headers }), env, { now: NOW })

  const same = await ask('?rev=2')
  assert.equal(same.status, 204)
  assert.equal(await same.text(), '')
  assert.equal(same.headers.get('cache-control'), 'no-store')
  const changed = await ask('?rev=1')
  assert.equal(changed.status, 200)
  assert.equal((await changed.json()).rev, 2)
  assert.equal(changed.headers.get('cache-control'), 'no-store')
  for (const junk of ['?rev=', '?rev=abc', '?rev=02', '?rev=2.0']) assert.equal((await ask(junk)).status, 200, junk)

  // Eski istemci (bugün yayındaki sürüm) güçlü etiket gönderir; aradaki sunucular etiketi
  // zayıfa çevirebilir (W/"2"). İkisi de eşleşir.
  assert.equal((await ask('', { 'if-none-match': '"2"' })).status, 304)
  assert.equal((await ask('', { 'if-none-match': 'W/"2"' })).status, 304)
  assert.equal((await ask('', { 'if-none-match': '"1", W/"2"' })).status, 304)
  assert.equal((await ask('', { 'if-none-match': '"1"' })).status, 200)
  assert.equal((await ask('', { 'if-none-match': 'W/"1"' })).status, 200)
})

test('etiket karşılaştırması zayıf ve güçlü biçimi eşit sayar', () => {
  assert.equal(etagMatches('"31"', '"31"'), true)
  assert.equal(etagMatches('W/"31"', '"31"'), true)
  assert.equal(etagMatches(' "30" , W/"31" ', '"31"'), true)
  assert.equal(etagMatches('*', '"31"'), true)
  assert.equal(etagMatches('"3"', '"31"'), false)
  assert.equal(etagMatches('31', '"31"'), false)
  assert.equal(etagMatches(null, '"31"'), false)
  assert.equal(etagMatches('', '"31"'), false)
})

/** Tek elli oturum; `entries` güncel modelle (m) ya da `legacy` ise eski biçimle yazılır. */
function oneHand(entries, { legacy = false, mode = 'single', cezasiz = false } = {}) {
  let s = createSession({ mode, names: ['Ali', 'Veli', 'Can', 'Ece'], teamOf: [0, 1, 0, 1], handsPerParti: 9, cezasiz })
  s = addHand(s, s.partis[0].id, entries)
  if (legacy) s = { ...s, partis: s.partis.map((p) => ({ ...p, hands: p.hands.map(({ m: _m, ...h }) => h) })) }
  return s
}
const e = (kalan, extra = {}) => ({ kalan, cezalar: [], rekor: false, ...extra })

test('sunucu, uygulamanın üretemeyeceği elleri reddeder', async () => {
  const bad = {
    'iki bitiren': { o1: e(-101), o2: e(-101), o3: e(10), o4: e(20) },
    'eksi puan −101 değil': { o1: e(-202), o2: e(5), o3: e(10), o4: e(20) },
    'küçük eksi': { o1: e(-1, { okey: true }), o2: e(5), o3: e(10), o4: e(20) },
    'sekiz kat (çift + elden)': { o1: e(-101, { cift: true, okey: true, elden: true }), o2: e(202), o3: e(202), o4: e(202) },
    'bitmeyende okey': { o1: e(-101), o2: e(5, { okey: true }), o3: e(10), o4: e(20) },
    'çiftsiz çift cezası': { o1: e(-101), o2: e(150, { ciftCeza: true }), o3: e(10), o4: e(20) },
    'bitende çift cezası': { o1: e(-101, { cift: true, ciftCeza: true }), o2: e(5), o3: e(10), o4: e(20) },
    'düşük kalanda çift cezası': { o1: e(-101), o2: e(50, { cift: true, ciftCeza: true }), o3: e(10), o4: e(20) },
    'geçersiz ceza tutarı': { o1: e(-101), o2: e(5, { cezalar: [7] }), o3: e(10), o4: e(20) },
  }
  for (const [what, entries] of Object.entries(bad)) {
    const { env, id, key } = setup()
    assert.equal((await put(env, id, key, { rev: 1, session: oneHand(entries) })).status, 400, what)
    // Aynı sayılar eski biçimli elde (elle yazılmış, katsayısız) geçerlidir; orada "çifte bitti" −202'dir.
    if (what === 'eksi puan −101 değil') {
      assert.equal((await put(env, id, key, { rev: 1, session: oneHand(entries, { legacy: true }) })).status, 201, what)
    }
    // Cihazdaki Geçmiş ve izleyen ekran gevşek okur: önceden kaydedilmiş oyun kaybolmaz.
    assert.ok(tryCleanSession(oneHand(entries)), what)
  }
})

test('uygulamanın el girişinden çıkan her el sunucudan geçer', async () => {
  const players = [{ id: 'o1', name: 'Ali' }, { id: 'o2', name: 'Veli' }, { id: 'o3', name: 'Can' }, { id: 'o4', name: 'Ece' }]
  const teams = [['o1', 'o3'], ['o2', 'o4']]
  const d = (kalan, extra = {}) => ({ kalan: String(kalan), cezalar: [], rekor: false, ...extra })
  const drafts = [
    [{ o1: d(-101), o2: d(40, { cezalar: [101, 260, 10] }), o3: d(25, { rekor: true }), o4: d(202) }, null],
    [{ o1: d(-101, { cift: true, okey: true }), o2: d(150, { cift: true }), o3: d(0, { rekor: true }), o4: d(202) }, null],
    [{ o1: d(-101, { elden: true, okey: true }), o2: d(202), o3: d(202), o4: d(202) }, null],
    [{ o1: d(30), o2: d(101, { cift: true }), o3: d(202), o4: d(5) }, null],
    // Çiftten açıp elinde tam 202 kalan (505) ve aynı elde açamayan (202).
    [{ o1: d(-101, { okey: true }), o2: d(202, { cift: true }), o3: d(202), o4: d(5) }, null],
    [{ o1: d(-101, { cift: true }), o2: d(120, { cift: true }), o3: d(77), o4: d(130, { cift: true, ciftCezaYok: true }) }, teams],
  ]
  for (const [draft, t] of drafts) {
    for (const cezali of [true, false]) {
      const { errors, entries } = validateHand(draft, players, t, { cezali })
      assert.deepEqual(errors, [])
      const { env, id, key } = setup()
      const session = oneHand(entries, { mode: t ? 'team' : 'single', cezasiz: !cezali })
      assert.equal((await put(env, id, key, { rev: 1, session })).status, 201, JSON.stringify(entries))
    }
  }
  // Cezalı girilip sonradan cezasıza çevrilen oyunda eski eldeki çift cezası durur ve kabul edilir.
  const { entries } = validateHand(drafts[3][0], players, null, { cezali: true })
  assert.equal(entries.o2.ciftCeza, true)
  const { env, id, key } = setup()
  assert.equal((await put(env, id, key, { rev: 1, session: oneHand(entries, { cezasiz: true }) })).status, 201)
})

test('adlarda görünmez ve yön değiştiren karakterler: sunucu reddeder, okurken atılır', async () => {
  const named = (name) => ({ ...sampleSession(), players: sampleSession().players.map((p, i) => (i ? p : { ...p, name })) })
  for (const name of ['\u202EilA', 'A\u200Bli', '\u200B', '\u3164', '\u2800\u2800', 'Ali\u200E']) {
    const { env, id, key } = setup()
    assert.equal((await put(env, id, key, { rev: 1, session: named(name) })).status, 400, JSON.stringify(name))
  }
  assert.equal(tryCleanSession(named('\u202EilA')).players[0].name, 'ilA')
  assert.equal(tryCleanSession(named('\u200B')), null)
  // Emoji birleştiricisi ve Türkçe harfler dokunulmadan geçer.
  for (const name of ['Çağrı', 'İpek Öz', '👨‍👩‍👧', 'Ali 🇹🇷']) {
    const { env, id, key } = setup()
    assert.equal((await put(env, id, key, { rev: 1, session: named(name) })).status, 201, name)
    assert.equal(tryCleanSession(named(name)).players[0].name, name)
  }
  // Uygulama oyunu kurarken adı kendisi temizler.
  const s = createSession({ mode: 'single', names: ['\u202EAli\u200B ', 'Veli', 'Can', 'Ece'], teamOf: [0, 1, 0, 1], handsPerParti: 9 })
  assert.equal(s.players[0].name, 'Ali')
})
