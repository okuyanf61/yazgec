// Derlemede üretilen dosyalar: /kurallar.md, /kurallar (statik sayfa), robots.txt, sitemap.xml,
// manifest ve service worker. Hepsi src/lib altındaki tek kaynaktan beslenir; elle eşitlenen kopya yok.

import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { RULES_PATH, RULES_TEXT_PATH, rulesHtml, rulesMarkdown } from '../src/lib/rules.js'
import {
  QUESTIONS,
  questionDescription,
  questionHtml,
  questionJsonLd,
  questionPath,
  questionsIndexHtml,
} from '../src/lib/questions.js'
import {
  CF_BEACON_TOKEN,
  RULES_DESCRIPTION,
  RULES_TITLE,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_SHORT_NAME,
  SITE_TITLE,
  SITE_URL as DEFAULT_SITE_URL,
} from '../src/lib/site.js'

import { pageSecurityHeaders } from '../worker/security.js'

// Sitenin adresi: derlemede SITE_URL ortam değişkeniyle değiştirilebilir (kendi sunucunda çalıştırırken);
// verilmezse src/lib/site.js içindeki adres kullanılır.
const SITE_URL = (process.env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '')

const here = (path) => new URL(path, import.meta.url)

const attr = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** index.html içindeki %AD% yer tutucuları. */
export function fillHtml(html, { title = SITE_TITLE, description = SITE_DESCRIPTION, path = '/' } = {}) {
  const values = {
    TITLE: attr(title),
    DESCRIPTION: attr(description),
    SITE_NAME: attr(SITE_NAME),
    SHORT_NAME: attr(SITE_SHORT_NAME),
    URL: `${SITE_URL}${path}`,
    IMAGE: `${SITE_URL}/og.png`,
    ANALYTICS: CF_BEACON_TOKEN
      ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${JSON.stringify(
          { token: CF_BEACON_TOKEN },
        )}'></script>`
      : '',
  }
  return html.replace(/%([A-Z_]+)%/g, (all, key) => (key in values ? values[key] : all))
}

export const manifest = () => ({
  name: SITE_NAME,
  short_name: SITE_SHORT_NAME,
  description: SITE_DESCRIPTION,
  lang: 'tr',
  id: '/',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'any',
  background_color: '#F6F5EF',
  theme_color: '#F6F5EF',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
})

export const robotsTxt = () =>
  ['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /gecmis', '', `Sitemap: ${SITE_URL}/sitemap.xml`, ''].join('\n')

export const sitemapXml = () =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <url><loc>${SITE_URL}/</loc></url>`,
    `  <url><loc>${SITE_URL}${RULES_PATH}</loc></url>`,
    ...QUESTIONS.map((q) => `  <url><loc>${SITE_URL}${questionPath(q)}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n')

/** Ana sayfanın HTML'inden kural sayfası: içerik sayfaya gömülür, betik çalışmadan da okunur. */
export function rulesPage(indexHtml) {
  return indexHtml.replace(
    '<div id="root"></div>',
    `<div id="root"><main class="page rules"><article class="rules-doc">\n${rulesHtml()}\n${questionsIndexHtml()}\n</article></main></div>`,
  )
}

export const questionTitle = (q) => `${q.title} · ${SITE_NAME}`

/** Ana sayfanın HTML'inden soru sayfası: cevap sayfaya gömülür, soru-cevap verisi başlığa eklenir. */
export function questionPage(indexHtml, q) {
  // "<" kaçırılır ki veri, betik etiketini kapatamasın.
  const data = JSON.stringify(questionJsonLd(q)).replace(/</g, '\\u003c')
  return indexHtml
    .replace('</head>', `<script type="application/ld+json">${data}</script>\n</head>`)
    .replace(
      '<div id="root"></div>',
      `<div id="root"><main class="page rules"><article class="rules-doc">\n${questionHtml(q)}\n</article></main></div>`,
    )
}

/**
 * Statik dosyaların başlık kuralları (`_headers`): Cloudflare ve kendi sunucusu (server/assets.js) okur.
 * Güvenlik başlıkları her dosyada geçerlidir; CSP ana sayfadaki satır içi betiğin özetini taşır,
 * bu yüzden dosya derlemede üretilir (bütün sayfalar aynı betiği kullanır).
 */
export async function headersFile(indexHtml) {
  const security = await pageSecurityHeaders(indexHtml)
  return [
    '# Bu dosya derlemede üretilir (tools/site-plugin.js); elle değiştirme.',
    '/*',
    ...Object.entries(security).map(([name, value]) => `  ${name}: ${value}`),
    '',
    '# Adında içerik özeti olan dosyalar hiç değişmez; uzun süre önbellekte kalabilir.',
    '# index.html varsayılan başlıkla kalır (max-age=0, must-revalidate): her açılışta yeniden doğrulanır.',
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n')
}

/** Çevrimdışı açılış için önbelleğe alınacak public dosyaları. */
const PRECACHE_PUBLIC = /^(favicon\.svg|favicon\.ico|icon-192\.png|apple-touch-icon\.png)$/

export function buildServiceWorker({ template, indexHtml, assetPaths, publicFiles }) {
  const entries = assetPaths.filter((p) => indexHtml.includes(p))
  const precache = [
    '/',
    ...assetPaths,
    ...publicFiles.filter((f) => PRECACHE_PUBLIC.test(f)).map((f) => `/${f}`),
    '/manifest.webmanifest',
    RULES_TEXT_PATH,
  ].sort()
  const version = createHash('sha256')
    .update(template)
    .update(indexHtml)
    .update(rulesMarkdown())
    .update(JSON.stringify(precache))
    .digest('hex')
    .slice(0, 12)
  return template
    .replace("'__VERSION__'", JSON.stringify(version))
    .replace('__PRECACHE__', JSON.stringify(precache))
    .replace('__ENTRIES__', JSON.stringify(entries))
}

export default function sitePlugin() {
  return {
    name: 'yazgec-site',
    transformIndexHtml: { order: 'pre', handler: (html) => fillHtml(html) },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url || '').split('?')[0]
        if (path === RULES_TEXT_PATH) {
          res.setHeader('content-type', 'text/markdown; charset=utf-8')
          res.end(rulesMarkdown())
        } else if (path === '/manifest.webmanifest') {
          res.setHeader('content-type', 'application/manifest+json; charset=utf-8')
          res.end(JSON.stringify(manifest()))
        } else next()
      })
    },
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const emit = (fileName, source) => this.emitFile({ type: 'asset', fileName, source })
        const indexHtml = String(bundle['index.html'].source)

        // Kural ve soru sayfaları: ana sayfanın başlığı, açıklaması ve adresi o sayfanınkilerle değişir.
        const retitle = (what, { title, description, path }) => {
          let html = indexHtml
          for (const [from, to] of [
            [attr(SITE_TITLE), attr(title)],
            [attr(SITE_DESCRIPTION), attr(description)],
            [`"${SITE_URL}/"`, `"${SITE_URL}${path}"`],
          ]) {
            if (!html.includes(from)) this.error(`${what}: index.html içinde bulunamadı: ${from}`)
            html = html.replaceAll(from, to)
          }
          return html
        }
        const rulesIndex = retitle('kural sayfası', {
          title: RULES_TITLE,
          description: RULES_DESCRIPTION,
          path: RULES_PATH,
        })
        for (const q of QUESTIONS) {
          const page = retitle('soru sayfası', {
            title: questionTitle(q),
            description: questionDescription(q),
            path: questionPath(q),
          })
          emit(`${questionPath(q).slice(1)}.html`, questionPage(page, q))
        }

        emit('_headers', await headersFile(indexHtml))
        emit('kurallar.md', rulesMarkdown())
        emit('kurallar.html', rulesPage(rulesIndex))
        emit('robots.txt', robotsTxt())
        emit('sitemap.xml', sitemapXml())
        emit('manifest.webmanifest', JSON.stringify(manifest(), null, 2))
        emit(
          'sw.js',
          buildServiceWorker({
            template: readFileSync(here('./sw.js'), 'utf8'),
            indexHtml,
            assetPaths: Object.keys(bundle)
              .filter((name) => name.startsWith('assets/'))
              .map((name) => `/${name}`),
            publicFiles: readdirSync(here('../public/')),
          }),
        )
      },
    },
  }
}
