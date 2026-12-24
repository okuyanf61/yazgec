// Sitenin adresi: kalıcı adres, Worker'ın bağlı olduğu alan adları ve adresten üretilen dosyalar
// birbirini tutmalı.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fillHtml, robotsTxt, sitemapXml } from '../tools/site-plugin.js'
import { SITE_URL } from '../src/lib/site.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

/** wrangler.jsonc: yorum satırları atılıp JSON olarak okunur (dosyada satır içi yorum yok). */
const wranglerConfig = () =>
  JSON.parse(
    read('../wrangler.jsonc')
      .split('\n')
      .filter((line) => !line.trim().startsWith('//'))
      .join('\n'),
  )

test('kalıcı adres yazgec.mehmetfatih.com; sonunda eğik çizgi yok', () => {
  assert.equal(SITE_URL, 'https://yazgec.mehmetfatih.com')
})

test('Worker kalıcı adrese özel alan adı olarak bağlı; workers.dev ve önizleme adresleri kapalı', () => {
  const config = wranglerConfig()
  const hosts = config.routes.map((route) => route.pattern)
  assert.ok(hosts.includes(new URL(SITE_URL).host))
  assert.ok(config.routes.every((route) => route.custom_domain === true))
  assert.equal(config.workers_dev, false)
  assert.equal(config.preview_urls, false)
  // Yerel deneme ortamı canlı alan adlarını devralmaz.
  assert.deepEqual(config.env.local.routes, [])
})

test('eski deneme adresi kapalı: Worker yalnızca kalıcı adrese bağlı', () => {
  assert.deepEqual(wranglerConfig().routes.map((route) => route.pattern), [new URL(SITE_URL).host])
  assert.ok(!/yazboz/i.test(read('../wrangler.jsonc')))
})

test('Worker ve veritabanı aynı kalır: adres değişikliği veriyi taşımaz', () => {
  const config = wranglerConfig()
  assert.equal(config.name, 'yazgec')
  assert.equal(config.d1_databases[0].database_name, 'yazgec')
  assert.equal(config.d1_databases[0].binding, 'DB')
  assert.equal(config.d1_databases[0].database_id, 'd36943cd-4da4-4ef5-be01-277f02e46e14')
})

test('adresten üretilen her şey kalıcı adresi gösterir; eski adres hiçbirinde geçmez', () => {
  const index = fillHtml(read('../index.html'))
  assert.ok(index.includes(`<link rel="canonical" href="${SITE_URL}/"`))
  assert.ok(index.includes(`<meta property="og:url" content="${SITE_URL}/"`))
  assert.ok(robotsTxt().includes(`Sitemap: ${SITE_URL}/sitemap.xml`))
  const locs = [...sitemapXml().matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  assert.ok(locs.length > 2)
  assert.ok(locs.every((loc) => loc.startsWith(`${SITE_URL}/`)))
  for (const text of [index, robotsTxt(), sitemapXml(), read('../README.md')]) {
    assert.ok(!/yazboz[-a-z0-9]*\.mehmetfatih\.com/i.test(text))
  }
})
