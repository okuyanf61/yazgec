import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, clientIp } from '../server/app.js'
import { parseHeaders } from '../server/assets.js'
import { applyMigrations, openD1 } from '../server/d1.js'
import { LIMITS } from '../worker/api.js'
import { fillHtml, headersFile } from '../tools/site-plugin.js'
import { newShareId, newShareKey } from '../src/lib/share.js'
import { sampleSession } from './helpers.js'

const migrationsDir = new URL('../migrations/', import.meta.url)
const indexHtml = fillHtml(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))

const HEADERS_FILE = await headersFile(indexHtml)

/** Derlenmiş klasörün küçük bir kopyası ve boş bir veri klasörü. */
function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'yazgec-'))
  const dist = join(root, 'dist')
  mkdirSync(join(dist, 'assets'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), indexHtml)
  writeFileSync(join(dist, 'kurallar.html'), '<!doctype html><title>kurallar</title>')
  writeFileSync(join(dist, 'kurallar.md'), '# Kurallar\n')
  writeFileSync(join(dist, 'robots.txt'), 'User-agent: *\n')
  writeFileSync(join(dist, 'manifest.webmanifest'), '{}')
  writeFileSync(join(dist, 'sw.js'), '// sw')
  writeFileSync(join(dist, 'assets', 'index-AAA.js'), 'console.log(1)')
  writeFileSync(join(dist, '_headers'), HEADERS_FILE)
  writeFileSync(join(root, 'gizli.txt'), 'dışarıda')
  const dbFile = join(root, 'yazgec.sqlite')
  const open = (options = {}) => {
    const db = openD1(dbFile, { migrationsDir })
    return { db, app: createApp({ db, assetsDir: dist, ...options }) }
  }
  return { root, dist, dbFile, open, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

const get = (app, path, headers = {}, ip = '10.0.0.1') => app.handle(new Request(`http://yazgec.test${path}`, { headers }), ip)
const put = (app, id, key, body, { ip = '10.0.0.1', headers = {} } = {}) =>
  app.handle(
    new Request(`http://yazgec.test/api/oyun/${id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
      body: JSON.stringify(body),
    }),
    ip,
  )

test('statik dosyalar Cloudflare ile aynı tür ve önbellek başlıklarıyla gelir', async (t) => {
  const box = sandbox()
  t.after(box.cleanup)
  const { app, db } = box.open()
  t.after(() => db.close())

  const home = await get(app, '/')
  assert.equal(home.status, 200)
  assert.match(home.headers.get('content-type'), /^text\/html/)
  assert.equal(home.headers.get('cache-control'), 'public, max-age=0, must-revalidate')
  assert.equal(await home.text(), indexHtml)

  // Olmayan bir kural sayfası uygulamayı açar ama 404 ve noindex ile döner.
  const missing = await get(app, '/kurallar/olmayan-soru')
  assert.equal(missing.status, 404)
  assert.equal(missing.headers.get('x-robots-tag'), 'noindex')
  assert.equal(await missing.text(), indexHtml)
  assert.equal((await get(app, '/gecmis')).status, 200)

  const md = await get(app, '/kurallar.md')
  assert.equal(md.headers.get('content-type'), 'text/markdown; charset=utf-8')
  assert.equal(await md.text(), '# Kurallar\n')

  // Uzantısız adres kendi sayfasından gelir; .html adresi ona yönlenir.
  assert.match(await (await get(app, '/kurallar')).text(), /<title>kurallar/)
  const redirect = await get(app, '/kurallar.html')
  assert.equal(redirect.status, 307)
  assert.equal(redirect.headers.get('location'), '/kurallar')
  assert.equal((await get(app, '/index.html')).headers.get('location'), '/')

  // _headers kuralı: adında özet olan dosyalar uzun süre önbellekte kalır.
  const asset = await get(app, '/assets/index-AAA.js')
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable')
  assert.match(asset.headers.get('content-type'), /^text\/javascript/)
  assert.equal((await get(app, '/manifest.webmanifest')).headers.get('content-type'), 'application/manifest+json')
  assert.equal((await get(app, '/sw.js')).headers.get('cache-control'), 'public, max-age=0, must-revalidate')

  // Değişmediyse gövdesiz 304.
  const etag = md.headers.get('etag')
  assert.equal((await get(app, '/kurallar.md', { 'if-none-match': etag })).status, 304)
  const head = await app.handle(new Request('http://yazgec.test/kurallar.md', { method: 'HEAD' }), '10.0.0.1')
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
})

test('eksik dosya 404, uygulama yolları ana sayfa; klasörün dışı ve _headers okunmaz', async (t) => {
  const box = sandbox()
  t.after(box.cleanup)
  const { app, db } = box.open()
  t.after(() => db.close())

  for (const path of ['/assets/yok.js', '/yok.png', '/..%2Fgizli.txt', '/%2e%2e/gizli.txt', '/assets/..%2F..%2Fgizli.txt']) {
    const res = await get(app, path)
    assert.equal(res.status, 404, path)
    assert.ok(!(await res.text()).includes('dışarıda'), path)
  }
  assert.equal(await (await get(app, '/gecmis')).text(), indexHtml)
  // Başlık kuralları dosyası sunulmaz: adresi bir uygulama yolu gibi ana sayfayı açar.
  assert.equal(await (await get(app, '/_headers')).text(), indexHtml)
  const post = await app.handle(new Request('http://yazgec.test/gecmis', { method: 'POST', body: 'x' }), '10.0.0.1')
  assert.equal(post.status, 405)
  assert.equal(await (await get(app, '/healthz')).text(), 'ok\n')
})

test('güvenlik başlıkları: statik dosyalar, uygulama yolları, paylaşım sayfası ve API', async (t) => {
  const box = sandbox()
  t.after(box.cleanup)
  const { app, db } = box.open()
  t.after(() => db.close())

  for (const path of ['/', '/kurallar', '/gecmis', '/kurallar/olmayan-soru', `/oyun/${newShareId()}`]) {
    const res = await get(app, path)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path)
    assert.equal(res.headers.get('x-frame-options'), 'DENY', path)
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', path)
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/, path)
  }
  assert.equal((await get(app, '/assets/index-AAA.js')).headers.get('x-content-type-options'), 'nosniff')
  const api = await get(app, `/api/oyun/${newShareId()}`)
  assert.equal(api.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'")
  assert.equal(api.headers.get('x-frame-options'), 'DENY')
})

test('çift eğik çizgili adres: _headers okunmaz, başka siteye yönlendirme çıkmaz', async (t) => {
  const box = sandbox()
  t.after(box.cleanup)
  const { app, db } = box.open()
  t.after(() => db.close())

  for (const path of ['//_headers', '/%2F_headers', '///_headers']) {
    assert.equal(await (await get(app, path)).text(), indexHtml, path)
  }
  // "//kurallar" tarayıcıda başka bir siteye ("kurallar" adlı sunucuya) gider; yönlendirme tek eğik çizgiyle başlamalı.
  for (const path of ['//kurallar.html', '/%2Fkurallar.html']) {
    const res = await get(app, path)
    assert.equal(res.status, 307, path)
    assert.equal(res.headers.get('location'), '/kurallar', path)
  }
})

test('API: oyun oluşur, okunur, anahtarsız ve yanlış anahtarla yazılamaz; yeniden başlatınca durur', async (t) => {
  // İzleme sayacı örneklenir; zar burada hep "yaz" der.
  t.mock.method(Math, 'random', () => 0)
  const box = sandbox()
  t.after(box.cleanup)
  let { app, db } = box.open()
  const id = newShareId()
  const key = newShareKey()
  const session = sampleSession()

  assert.equal((await put(app, id, key, { rev: 1, session })).status, 201)
  assert.equal((await put(app, id, null, { rev: 2, session })).status, 401)
  assert.equal((await put(app, id, newShareKey(), { rev: 2, session })).status, 403)
  const read = await get(app, `/api/oyun/${id}`)
  assert.equal(read.status, 200)
  assert.deepEqual((await read.json()).session, session)
  await app.idle()

  // Sunucu kapanıp açılır: veri dosyada durur, göçler yeniden uygulanmaz.
  db.close()
  ;({ app, db } = box.open())
  t.after(() => db.close())
  const again = await get(app, `/api/oyun/${id}`, { 'if-none-match': '"0"' })
  assert.equal(again.status, 200)
  assert.equal((await again.json()).rev, 1)
  assert.equal((await put(app, id, key, { rev: 2, session })).status, 200)
  await app.idle()
  const views = db.sqlite.prepare("SELECT n FROM daily_stats WHERE key = 'izleme'").get()
  assert.equal(views.n, 10)
})

test('paylaşım linkinin HTML\'inde oyunun önizleme etiketleri var', async (t) => {
  const box = sandbox()
  t.after(box.cleanup)
  const { app, db } = box.open()
  t.after(() => db.close())
  const id = newShareId()
  await put(app, id, newShareKey(), { rev: 1, session: sampleSession() })
  const res = await get(app, `/oyun/${id}`)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('x-robots-tag'), 'noindex')
  const html = await res.text()
  assert.ok(html.includes('<meta property="og:title" content="Canlı skor: Ali, Veli, Can, Ece · Yazgeç"'))
  assert.ok(html.includes(`<meta property="og:url" content="http://yazgec.test/oyun/${id}"`))
})

test('istemci adresi: varsayılan bağlantının adresi; başlığa yalnızca ayarlanırsa güvenilir', () => {
  const h = (o) => new Headers(o)
  assert.equal(clientIp(h({ 'x-forwarded-for': '6.6.6.6', 'cf-connecting-ip': '7.7.7.7' }), '10.0.0.9'), '10.0.0.9')
  assert.equal(clientIp(h({ 'x-forwarded-for': '6.6.6.6, 203.0.113.5' }), '10.0.0.9', 'X-Forwarded-For'), '203.0.113.5')
  assert.equal(clientIp(h({ 'x-real-ip': '203.0.113.7' }), '10.0.0.9', 'x-real-ip'), '203.0.113.7')
  assert.equal(clientIp(h({}), '10.0.0.9', 'x-real-ip'), '10.0.0.9')
  assert.equal(clientIp(h({}), ''), 'yok')
})

test('IP başına sınır taklit edilen başlıkla aşılamaz; vekil arkasında gerçek adrese göre işler', async (t) => {
  const box = sandbox()
  t.after(box.cleanup)
  const session = sampleSession()
  const create = (app, options) => put(app, newShareId(), newShareKey(), { rev: 1, session }, options)

  const direct = box.open()
  t.after(() => direct.db.close())
  // Sayaç sınıra getirilir: bu adresten bir oyun daha oluşturulamaz.
  const first = await create(direct.app, { ip: '198.51.100.1' })
  assert.equal(first.status, 201)
  direct.db.sqlite.prepare("UPDATE counters SET n = ? WHERE bucket LIKE 'ip:%'").run(LIMITS.createsPerIpDay)
  for (const headers of [{}, { 'cf-connecting-ip': '1.1.1.1' }, { 'x-forwarded-for': '2.2.2.2' }]) {
    assert.equal((await create(direct.app, { ip: '198.51.100.1', headers })).status, 429)
  }
  assert.equal((await create(direct.app, { ip: '198.51.100.2' })).status, 201)
  direct.db.close()

  // Vekil arkasında: bağlantı hep vekilden gelir; adres vekilin yazdığı başlıktan okunur.
  const proxied = box.open({ trustProxyHeader: 'x-forwarded-for' })
  t.after(() => proxied.db.close())
  const viaProxy = (client) => create(proxied.app, { ip: '172.17.0.1', headers: { 'x-forwarded-for': `9.9.9.9, ${client}` } })
  assert.equal((await viaProxy('198.51.100.1')).status, 429)
  assert.equal((await viaProxy('198.51.100.3')).status, 201)
})

test('göçler bir kez uygulanır ve hangilerinin uygulandığı kaydedilir', (t) => {
  const box = sandbox()
  t.after(box.cleanup)
  const db = openD1(box.dbFile, { migrationsDir })
  const names = () => db.sqlite.prepare('SELECT name FROM schema_migrations ORDER BY name').all().map((r) => r.name)
  assert.deepEqual(names(), ['0001_init.sql', '0002_stats.sql'])
  assert.deepEqual(applyMigrations(db.sqlite, migrationsDir), [])
  db.close()
})

test('_headers dosyası kurallara ayrışır', () => {
  assert.deepEqual(parseHeaders('# not\n/assets/*\n  Cache-Control: public, max-age=1\n  X-A: b\n/x\n  Y: z\n'), [
    { pattern: '/assets/*', headers: [['cache-control', 'public, max-age=1'], ['x-a', 'b']] },
    { pattern: '/x', headers: [['y', 'z']] },
  ])
})

test('gerçek bağlantıyla: sunucu dinler, API ve statik dosyalar ağ üzerinden çalışır', async (t) => {
  const box = sandbox()
  t.after(box.cleanup)
  const { app, db } = box.open({ siteUrl: 'https://yazgec.ornek.test' })
  const server = createServer(app.listener)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(() => { db.close(); resolve() })))
  const base = `http://127.0.0.1:${server.address().port}`

  const md = await fetch(`${base}/kurallar.md`)
  assert.equal(md.headers.get('content-type'), 'text/markdown; charset=utf-8')
  assert.equal(await md.text(), '# Kurallar\n')
  assert.equal((await fetch(`${base}/yok.js`)).status, 404)

  const id = newShareId()
  const created = await fetch(`${base}/api/oyun/${id}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${newShareKey()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ rev: 1, session: sampleSession() }),
  })
  assert.equal(created.status, 201)
  assert.equal((await (await fetch(`${base}/api/oyun/${id}`)).json()).rev, 1)
  // SITE_URL verildiyse link önizlemesindeki adres odur (vekil arkasında doğru https adresi).
  const html = await (await fetch(`${base}/oyun/${id}`)).text()
  assert.ok(html.includes(`<meta property="og:url" content="https://yazgec.ornek.test/oyun/${id}"`))
})
