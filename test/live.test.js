import test from 'node:test'
import assert from 'node:assert/strict'
import { createWatcher, POLL } from '../src/lib/live.js'
import { fetchWithTimeout } from '../src/lib/net.js'
import { handleApi } from '../worker/api.js'
import { newShareId, newShareKey } from '../src/lib/share.js'
import { finishSession, endPartiEarly } from '../src/lib/session.js'
import { fakeD1, sampleSession } from './helpers.js'

// Sahte ağdaki isteğin (SQLite ve özet hesabı dahil) bitmesi için kısa bekleme.
const settle = () => new Promise((r) => setTimeout(r, 40))

async function rig({ publish = true } = {}) {
  const env = { DB: fakeD1() }
  const id = newShareId()
  const key = newShareKey()
  let rev = 0
  const server = {
    down: false,
    statuses: [],
    requests: [],
    async publish(session) {
      rev += 1
      const res = await handleApi(
        new Request(`https://yazgec.test/api/oyun/${id}`, {
          method: 'PUT',
          headers: { authorization: `Bearer ${key}` },
          body: JSON.stringify({ rev, session }),
        }),
        env,
      )
      assert.ok(res.ok)
    },
  }
  if (publish) await server.publish(sampleSession())

  const clock = { t: 1_000_000 }
  let pending = null
  const states = []
  const page = { visible: true }
  const watcher = createWatcher({
    id,
    isVisible: () => page.visible,
    now: () => clock.t,
    setTimer: (fn, ms) => (pending = { fn, ms }),
    clearTimer: () => (pending = null),
    onState: (s) => states.push(s),
    fetchFn: async (path, init) => {
      if (server.down) throw new TypeError('Failed to fetch')
      server.requests.push({ path, init })
      const res = await handleApi(new Request(`https://yazgec.test${path}`, init), env)
      server.statuses.push(res.status)
      return res
    },
  })
  const fire = async () => {
    const p = pending
    pending = null
    clock.t += p.ms
    p.fn()
    await settle()
  }
  return { server, watcher, states, clock, fire, env, page, delay: () => pending?.ms ?? null }
}

test('izleyen ekran oyunu yükler ve yenilemeden günceller', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  assert.equal(r.watcher.state.status, 'live')
  assert.equal(r.watcher.state.session.partis[0].hands.length, 1)
  assert.equal(r.delay(), POLL.live)

  await r.server.publish(sampleSession({ hands: 2 }))
  await r.fire()
  assert.equal(r.watcher.state.session.partis[0].hands.length, 2)
  assert.equal(r.watcher.state.rev, 2)
})

test('değişiklik yoksa gövdesiz kısa yanıt alır; skor değişmez, denetim zamanı ilerler', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  const first = r.watcher.state
  await r.fire()
  await r.fire()
  assert.deepEqual(r.server.statuses, [200, 204, 204])
  assert.equal(r.watcher.state.session, first.session)
  assert.equal(r.watcher.state.status, 'live')
  assert.ok(r.watcher.state.checkedAt > first.checkedAt)
  // Sürüm adresle gider, tarayıcının önbelleği kullanılmaz, koşullu başlık gönderilmez.
  assert.deepEqual(r.server.requests.map((q) => q.path.split('?')[1] || ''), ['', 'rev=1', 'rev=1'])
  for (const q of r.server.requests) assert.deepEqual(q.init, { cache: 'no-store' })
})

test('biten oyunu sormayı bırakır; sekme yeniden öne gelince bir kez bakar', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  const s = sampleSession()
  await r.server.publish(finishSession(endPartiEarly(s, s.partis[0].id)))
  await r.fire()
  assert.equal(r.watcher.state.status, 'finished')
  assert.equal(r.delay(), null)

  r.page.visible = false
  r.watcher.wake()
  r.page.visible = true
  r.clock.t += 60_000
  r.watcher.wake()
  await settle()
  assert.equal(r.server.statuses.at(-1), 204)
  assert.equal(r.delay(), null)
  // Görünürken art arda gelen çağrılar yeni istek atmaz.
  const count = r.server.statuses.length
  r.clock.t += 60_000
  r.watcher.wake()
  r.watcher.wake()
  await settle()
  assert.equal(r.server.statuses.length, count)
})

test('sekme gizliyken sormaz; zamanlayıcı kurulu kalır ve görünür olunca yoklama sürer', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  const count = r.server.statuses.length
  r.page.visible = false
  await r.fire()
  await r.fire()
  assert.equal(r.server.statuses.length, count)
  assert.equal(r.delay(), POLL.live)

  // "Yeniden göründü" olayı hiç gelmese de bir sonraki zamanlayıcı yoklamayı sürdürür.
  r.page.visible = true
  await r.server.publish(sampleSession({ hands: 2 }))
  await r.fire()
  assert.equal(r.server.statuses.length, count + 1)
  assert.equal(r.watcher.state.session.partis[0].hands.length, 2)
  assert.equal(r.delay(), POLL.live)
})

test('sayfa gizliyken yüklenip görünürlük olayı gelmezse de güncellenir', async () => {
  // Link başka bir uygulamadan açılırken sayfa "gizli" yüklenebilir; olay gelmeyebilir.
  const r = await rig()
  r.page.visible = false
  r.watcher.start()
  await settle()
  assert.equal(r.watcher.state.status, 'live')
  assert.equal(r.server.statuses.length, 1)
  assert.equal(r.delay(), POLL.live)

  r.page.visible = true
  await r.server.publish(sampleSession({ hands: 2 }))
  await r.fire()
  assert.equal(r.watcher.state.session.partis[0].hands.length, 2)
})

test('uyan: gecikmiş ya da kaybolmuş yoklamayı hemen yapar, gereksiz istek atmaz', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  const count = () => r.server.statuses.length
  const base = count()

  // Zamanı gelmemişken (odak, sayfa gösterimi gibi olaylar art arda gelse de) istek yok.
  r.clock.t += 5_000
  r.watcher.wake()
  r.watcher.wake()
  await settle()
  assert.equal(count(), base)

  // Zamanlayıcı arka planda uyutulmuş: süre geçti ama tetiklenmedi. Uyanınca hemen sorar.
  await r.server.publish(sampleSession({ hands: 2 }))
  r.clock.t += POLL.live
  r.watcher.wake()
  r.watcher.wake()
  await settle()
  assert.equal(count(), base + 1)
  assert.equal(r.watcher.state.session.partis[0].hands.length, 2)
  assert.equal(r.delay(), POLL.live)

  // Gizlenip hemen geri gelince bir kez sorar; iki istek arasında en az kısa bir süre bırakır.
  r.page.visible = false
  r.watcher.wake()
  r.page.visible = true
  r.watcher.wake()
  await settle()
  assert.equal(count(), base + 1, 'az önce soruldu')
  r.clock.t += POLL.minGap
  r.watcher.wake()
  await settle()
  assert.equal(count(), base + 2)
})

test('elle yenileme gizli sekmede de sorar', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  r.page.visible = false
  const count = r.server.statuses.length
  r.watcher.refresh()
  await settle()
  assert.equal(r.server.statuses.length, count + 1)
})

test('uzun süre değişiklik olmazsa seyrekleşir, sonra durur', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  r.clock.t += POLL.quietAfter
  await r.fire()
  assert.equal(r.delay(), POLL.quiet)
  r.clock.t += POLL.stopAfter
  await r.fire()
  assert.equal(r.watcher.state.status, 'paused')
  assert.equal(r.delay(), null)

  r.watcher.refresh()
  await settle()
  assert.equal(r.watcher.state.status, 'live')
  assert.equal(r.delay(), POLL.live)
})

test('oyun henüz sunucuda yoksa bekler, gelince gösterir', async () => {
  const r = await rig({ publish: false })
  r.watcher.start()
  await settle()
  assert.equal(r.watcher.state.status, 'missing')
  assert.equal(r.delay(), POLL.missing)
  await r.server.publish(sampleSession())
  await r.fire()
  assert.equal(r.watcher.state.status, 'live')
})

test('olmayan oyunu sonsuza kadar sormaz', async () => {
  const r = await rig({ publish: false })
  r.watcher.start()
  await settle()
  for (let i = 1; i < POLL.missingTries; i++) await r.fire()
  assert.equal(r.delay(), null)
  assert.equal(r.server.statuses.length, POLL.missingTries)
})

test('bağlantı kesilince son skor ekranda kalır, gelince sürer', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  r.server.down = true
  await r.fire()
  assert.equal(r.watcher.state.status, 'offline')
  assert.equal(r.watcher.state.session.partis[0].hands.length, 1)
  assert.equal(r.delay(), POLL.errors[0])
  await r.fire()
  assert.equal(r.delay(), POLL.errors[1])
  r.server.down = false
  await r.fire()
  assert.equal(r.watcher.state.status, 'live')
  assert.equal(r.delay(), POLL.live)
})

test('paylaşım kapalıysa bunu söyler ve seyrek dener', async () => {
  const r = await rig({ publish: false })
  r.env.DB = undefined
  r.watcher.start()
  await settle()
  assert.equal(r.watcher.state.status, 'off')
  assert.equal(r.delay(), POLL.off)
})

test('yanıtsız kalan istek süre dolunca iptal edilir', async () => {
  const hang = (url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('iptal', 'AbortError')))
    })
  await assert.rejects(fetchWithTimeout('/api/oyun/x', { cache: 'no-store' }, { ms: 20, fetchFn: hang }), /iptal/)
  // Zamanında gelen yanıt olduğu gibi döner ve verilen ayarlar korunur.
  let seen
  const ok = async (url, init) => {
    seen = init
    return new Response('tamam')
  }
  const res = await fetchWithTimeout('/x', { cache: 'no-store' }, { ms: 1000, fetchFn: ok })
  assert.equal(await res.text(), 'tamam')
  assert.equal(seen.cache, 'no-store')
  assert.ok(seen.signal instanceof AbortSignal)
})

test('askıda kalan yoklama iptal olunca izleyen ekran yeniden dener', async () => {
  const r = await rig()
  r.watcher.start()
  await settle()
  r.server.down = true // iptal edilen istek, ulaşılamayan sunucu gibi hata verir
  await r.fire()
  assert.equal(r.watcher.state.status, 'offline')
  assert.equal(r.delay(), POLL.errors[0])
  r.server.down = false
  await r.server.publish(sampleSession({ hands: 2 }))
  await r.fire()
  assert.equal(r.watcher.state.status, 'live')
  assert.equal(r.watcher.state.session.partis[0].hands.length, 2)
})
