import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import worker from '../worker/index.js'
import { applyPreview, gamePreview } from '../worker/preview.js'
import { handleApi } from '../worker/api.js'
import { buildServiceWorker, fillHtml, headersFile, manifest, questionPage, robotsTxt, rulesPage, sitemapXml } from '../tools/site-plugin.js'
import { inlineScripts, pageSecurityHeaders } from '../worker/security.js'
import { QUESTIONS } from '../src/lib/questions.js'
import { endPartiEarly, finishSession } from '../src/lib/session.js'
import { newShareId, newShareKey } from '../src/lib/share.js'
import { SITE_URL } from '../src/lib/site.js'
import { fakeD1, sampleSession } from './helpers.js'

const indexHtml = fillHtml(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))
const NOW = Date.parse('2026-12-23T10:00:00Z')

test('ana sayfada başlık, açıklama ve önizleme etiketleri dolu', () => {
  assert.ok(!/%[A-Z_]+%/.test(indexHtml), 'doldurulmamış yer tutucu var')
  assert.match(indexHtml, /<title>Yazgeç[^<]+<\/title>/)
  assert.match(indexHtml, /<meta name="description" content="[^"]{50,}"/)
  assert.ok(indexHtml.includes(`<meta property="og:image" content="${SITE_URL}/og.png"`))
  assert.ok(indexHtml.includes(`<link rel="canonical" href="${SITE_URL}/"`))
  assert.ok(indexHtml.includes('rel="manifest"'))
  assert.ok(indexHtml.includes('rel="apple-touch-icon"'))
  // Ziyaret sayımı belirteci girilmediyse sayfada başka adresten gelen betik yoktur.
  assert.ok(!indexHtml.includes('cloudflareinsights'))
})

test('manifest ana ekrana eklenebilir bir uygulama tanımlar; ikon dosyaları yerinde', () => {
  const m = manifest()
  assert.equal(m.display, 'standalone')
  assert.equal(m.start_url, '/')
  assert.ok(m.icons.some((i) => i.sizes === '192x192'))
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && !i.purpose))
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'))
  // Tarayıcıların kendiliğinden istediği dosyalar da statik olmalı ki Worker'a düşmesin.
  for (const file of [...m.icons.map((i) => i.src), '/favicon.ico', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', '/og.png']) {
    const png = readFileSync(new URL(`../public${file}`, import.meta.url))
    assert.ok(png.length > 500, file)
  }
})

test('robots.txt ve site haritası: paylaşılan oyunlar haritada yok', () => {
  assert.ok(robotsTxt().includes('Disallow: /api/'))
  assert.ok(robotsTxt().includes(`Sitemap: ${SITE_URL}/sitemap.xml`))
  assert.ok(sitemapXml().includes(`${SITE_URL}/kurallar`))
  assert.ok(!sitemapXml().includes('/oyun/'))
})

test('statik kural sayfası kuralları betik çalışmadan da içerir', () => {
  const page = rulesPage(indexHtml)
  assert.ok(page.includes('Puan yazma'))
  assert.ok(page.includes('<a href="#puan">'))
  assert.ok(page.includes('−202'))
  assert.ok(page.includes('<script type="module"'))
})

test('service worker: sürüm içerikle değişir, API ve oyun verisi önbelleğe girmez', () => {
  const template = readFileSync(new URL('../tools/sw.js', import.meta.url), 'utf8')
  const build = (html, assets) =>
    buildServiceWorker({ template, indexHtml: html, assetPaths: assets, publicFiles: ['favicon.svg', 'og.png', '_headers'] })
  const html = '<script src="/assets/index-AAA.js"></script><link href="/assets/index-BBB.css">'
  const a = build(html, ['/assets/index-AAA.js', '/assets/index-BBB.css'])
  const b = build(html.replace('AAA', 'CCC'), ['/assets/index-CCC.js', '/assets/index-BBB.css'])
  const version = (sw) => /const VERSION = "([0-9a-f]{12})"/.exec(sw)[1]
  assert.notEqual(version(a), version(b))
  assert.equal(version(a), version(build(html, ['/assets/index-AAA.js', '/assets/index-BBB.css'])))
  assert.ok(!a.includes('__'))

  const precache = JSON.parse(/const PRECACHE = (\[.*\])/.exec(a)[1])
  assert.ok(precache.includes('/'))
  assert.ok(precache.includes('/assets/index-AAA.js'))
  assert.ok(precache.includes('/kurallar.md'))
  assert.ok(precache.includes('/favicon.svg'))
  assert.ok(!precache.some((p) => p.startsWith('/api/') || p.startsWith('/oyun/') || p === '/og.png' || p === '/_headers'))
  assert.deepEqual(JSON.parse(/const ENTRIES = (\[.*\])/.exec(a)[1]), ['/assets/index-AAA.js', '/assets/index-BBB.css'])
})

test('service worker karışık sürümü kurmaz ve API isteklerine dokunmaz', async () => {
  const template = readFileSync(new URL('../tools/sw.js', import.meta.url), 'utf8')
  const html = '<script src="/assets/index-AAA.js"></script>'
  const source = buildServiceWorker({ template, indexHtml: html, assetPaths: ['/assets/index-AAA.js'], publicFiles: [] })

  // Service worker ortamının küçük bir taklidi.
  function boot(serve) {
    const stores = new Map()
    const open = async (name) => {
      if (!stores.has(name)) stores.set(name, new Map())
      const store = stores.get(name)
      return { put: async (k, v) => void store.set(k, v), match: async (k) => store.get(k)?.clone() }
    }
    const listeners = {}
    const scope = {
      location: { origin: 'https://yazgec.test' },
      caches: { open, keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n) },
      clients: { claim: async () => {} },
      skipWaiting: async () => {},
      addEventListener: (type, fn) => (listeners[type] = fn),
    }
    const fetchFn = async (input) => serve(typeof input === 'string' ? input : new URL(input.url).pathname)
    new Function('self', 'caches', 'fetch', source)(scope, scope.caches, fetchFn)
    const run = async (type) => {
      let work
      listeners[type]({ waitUntil: (p) => (work = p) })
      await work
    }
    const request = (path, mode = 'cors', method = 'GET') => {
      let answer
      listeners.fetch({
        request: { url: `https://yazgec.test${path}`, method, mode },
        respondWith: (p) => (answer = p),
      })
      return answer
    }
    return { run, request, stores }
  }

  const ok = (body) => new Response(body, { status: 200 })
  const good = boot(async (path) =>
    path === '/' ? ok(html) : path === '/assets/index-AAA.js' ? ok('kod') : path === '/manifest.webmanifest' ? ok('{}') : path === '/kurallar.md' ? ok('# kurallar') : new Response('yok', { status: 404 }),
  )
  await good.run('install')
  await good.run('activate')
  assert.equal(good.stores.size, 1)
  // Uygulama yolları (paylaşım linki dahil) önbellekteki ana sayfayı açar; veri /api/ üzerinden gelir.
  assert.equal(await (await good.request('/oyun/abc', 'navigate')).text(), html)
  assert.equal(await (await good.request('/', 'navigate')).text(), html)
  assert.equal(await (await good.request('/assets/index-AAA.js')).text(), 'kod')
  assert.equal(good.request('/api/oyun/abc'), undefined)
  assert.equal(good.request('/api/oyun/abc', 'cors', 'PUT'), undefined)
  assert.equal(good.request('/kurallar.md', 'navigate'), undefined)
  assert.equal(good.request('/og.png'), undefined)

  // Yayın yayılırken: ana sayfa eski yayından (başka dosya adı) geldi.
  const mixed = boot(async (path) => (path === '/' ? ok('<script src="/assets/index-ESKI.js"></script>') : ok('x')))
  await assert.rejects(mixed.run('install'), /karışık sürüm/)
  assert.equal(mixed.stores.size, 0)

  // Yayın yayılırken: kod dosyası henüz bu kenar sunucuda yok.
  const missing = boot(async (path) => (path === '/' ? ok(html) : new Response('yok', { status: 404 })))
  await assert.rejects(missing.run('install'), /indirilemedi/)
  assert.equal(missing.stores.size, 0)
})

test('oyun önizlemesi: adlar ve skor; biten oyunda şampiyon', () => {
  const live = gamePreview(JSON.stringify(sampleSession()))
  assert.equal(live.title, 'Canlı skor: Ali, Veli, Can, Ece · Yazgeç')
  assert.ok(live.description.includes('Ali −101'))
  assert.ok(live.description.includes('1 el oynandı'))

  const played = sampleSession()
  const done = gamePreview(finishSession(endPartiEarly(played, played.partis[0].id)))
  assert.equal(done.title, 'Şampiyon: Ali · Yazgeç')
  assert.ok(done.description.includes('Oyun bitti'))

  assert.equal(gamePreview('{bozuk'), null)
  assert.equal(gamePreview({ players: [] }), null)
})

test('önizleme etiketleri HTML olarak güvenli yazılır ve sayfa aramaya kapanır', () => {
  const out = applyPreview(indexHtml, {
    title: 'A"<b>&$1',
    description: 'x "y" <z> $&',
    url: 'https://yazgec.test/oyun/abc',
  })
  assert.ok(out.includes('<title>A&quot;&lt;b&gt;&amp;$1</title>'))
  assert.ok(out.includes('<meta property="og:title" content="A&quot;&lt;b&gt;&amp;$1"'))
  assert.ok(out.includes('<meta name="description" content="x &quot;y&quot; &lt;z&gt; $&amp;"'))
  assert.ok(out.includes('<meta property="og:description" content="x &quot;y&quot; &lt;z&gt; $&amp;"'))
  assert.ok(out.includes('<meta property="og:url" content="https://yazgec.test/oyun/abc"'))
  assert.ok(out.includes('<meta name="robots" content="noindex"'))
  assert.ok(!out.includes('rel="canonical"'))
  assert.ok(out.includes(`${SITE_URL}/og.png`))
})

async function sharedGame(session = sampleSession()) {
  const env = { DB: fakeD1(), ASSETS: { fetch: async () => new Response(indexHtml, { headers: { 'content-type': 'text/html' } }) } }
  const id = newShareId()
  const res = await handleApi(
    new Request(`https://yazgec.test/api/oyun/${id}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${newShareKey()}`, 'cf-connecting-ip': '1.2.3.4' },
      body: JSON.stringify({ rev: 1, session }),
    }),
    env,
    { now: NOW },
  )
  assert.equal(res.status, 201)
  return { env, id }
}

test('paylaşım linkinin HTML\'inde o oyunun önizleme etiketleri var', async () => {
  const { env, id } = await sharedGame()
  const res = await worker.fetch(new Request(`https://yazgec.test/oyun/${id}`), env, {})
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('x-robots-tag'), 'noindex')
  assert.match(res.headers.get('content-type'), /text\/html/)
  const html = await res.text()
  assert.ok(html.includes('<meta property="og:title" content="Canlı skor: Ali, Veli, Can, Ece · Yazgeç"'))
  assert.ok(html.includes(`<meta property="og:url" content="https://yazgec.test/oyun/${id}"`))
  assert.ok(html.includes('<div id="root"></div>'))
})

test('bilinmeyen, bozuk ya da veritabanı kapalıyken açılan link genel önizlemeyle açılır', async () => {
  const { env } = await sharedGame()
  for (const [path, e] of [
    [`/oyun/${newShareId()}`, env],
    ['/oyun/bozuk', env],
    [`/oyun/${newShareId()}`, { ASSETS: env.ASSETS }],
    [`/oyun/${newShareId()}`, { ASSETS: env.ASSETS, DB: { prepare: () => { throw new Error('kapalı') } } }],
  ]) {
    const res = await worker.fetch(new Request(`https://yazgec.test${path}`), e, {})
    assert.equal(res.status, 200, path)
    const html = await res.text()
    assert.ok(html.includes('<meta property="og:title" content="Canlı skor · Yazgeç"'), path)
    assert.ok(html.includes('content="noindex"'), path)
  }
})

test('öbür uygulama yolları ana sayfayı olduğu gibi açar, eksik dosya 404 alır', async () => {
  const { env } = await sharedGame()
  const page = await worker.fetch(new Request('https://yazgec.test/gecmis'), env, {})
  assert.equal(await page.text(), indexHtml)
  for (const path of ['/assets/yok.js', '/apple-touch-icon-120x120.png', '/yok.webmanifest']) {
    assert.equal((await worker.fetch(new Request(`https://yazgec.test${path}`), env, {})).status, 404, path)
  }
})

test('CSP: yalnızca kendi betikleri ve ana sayfadaki satır içi betik (özetiyle) çalışır', async () => {
  const scripts = inlineScripts(indexHtml)
  assert.equal(scripts.length, 1)
  const hash = createHash('sha256').update(scripts[0]).digest('base64')
  const csp = (await pageSecurityHeaders(indexHtml))['content-security-policy']
  const directive = (name) => csp.split('; ').find((d) => d.startsWith(`${name} `))
  assert.ok(directive('script-src').includes(`'sha256-${hash}'`))
  assert.ok(!directive('script-src').includes('unsafe'))
  assert.equal(directive('default-src'), "default-src 'self'")
  assert.equal(directive('object-src'), "object-src 'none'")
  assert.equal(directive('base-uri'), "base-uri 'none'")
  assert.equal(directive('frame-ancestors'), "frame-ancestors 'none'")

  // Kural ve soru sayfaları aynı betiği taşır; soru-cevap verisi (ld+json) betik sayılmaz.
  assert.deepEqual(inlineScripts(rulesPage(indexHtml)), scripts)
  assert.deepEqual(inlineScripts(questionPage(indexHtml, QUESTIONS[0])), scripts)
  // Başka bir satır içi betik eklenirse özeti politikada yoktur: tarayıcı çalıştırmaz.
  const other = createHash('sha256').update('alert(1)').digest('base64')
  assert.ok(!csp.includes(other))
})

test('_headers: güvenlik başlıkları bütün dosyalarda, uzun önbellek yalnızca /assets altında', async () => {
  const text = await headersFile(indexHtml)
  const all = text.split('\n/assets/*')[0]
  assert.ok(all.includes('\n/*\n'))
  assert.ok(all.includes(`content-security-policy: ${(await pageSecurityHeaders(indexHtml))['content-security-policy']}`))
  assert.ok(all.includes('x-frame-options: DENY'))
  assert.ok(!all.includes('immutable'))
  // Cloudflare bir başlık satırını 2000 karakterle sınırlar.
  assert.ok(text.split('\n').every((line) => line.length < 2000))
})

test('Worker\'ın ürettiği sayfalar güvenlik başlıklarını taşır', async () => {
  const { env, id } = await sharedGame()
  const expected = (await pageSecurityHeaders(indexHtml))['content-security-policy']
  for (const path of [`/oyun/${id}`, '/gecmis', '/kurallar/olmayan-soru']) {
    const res = await worker.fetch(new Request(`https://yazgec.test${path}`), env, {})
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path)
    assert.equal(res.headers.get('x-frame-options'), 'DENY', path)
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', path)
    // Önizleme etiketleri değişse de betik aynıdır: politika ana sayfanınkiyle aynı kalır.
    assert.equal(res.headers.get('content-security-policy'), expected, path)
  }
  const head = await worker.fetch(new Request('https://yazgec.test/gecmis', { method: 'HEAD' }), env, {})
  assert.equal(head.headers.get('x-frame-options'), 'DENY')
  assert.equal(await head.text(), '')
})
