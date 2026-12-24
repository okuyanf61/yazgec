import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  QUESTIONS,
  questionDescription,
  questionFromPath,
  questionHtml,
  questionJsonLd,
  questionPath,
  questionsIndexHtml,
} from '../src/lib/questions.js'
import { RULES, fmt, rulesMarkdown } from '../src/lib/rules.js'
import { fillHtml, questionPage, questionTitle, rulesPage, sitemapXml } from '../tools/site-plugin.js'
import {
  ACAMADI,
  ACMA_CIFT,
  ACMA_SERI,
  BITTI,
  CEZA_ADIM,
  CEZA_CIFT_KAT,
  CEZA_TEK_KAT,
  CIFT_ACAN_KAT,
  CIFT_CEZA,
  KATSAYI_MAX,
  OKEY_KALAN,
  OZEL_BITIS_KAT,
  REKOR,
  REKOR_CIFT,
  REKOR_SERI,
  handScore,
  EL_MODELI,
} from '../src/lib/scoring.js'
import { SITE_URL } from '../src/lib/site.js'

const indexHtml = fillHtml(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))
const bySlug = (slug) => QUESTIONS.find((q) => q.slug === slug)
const entry = (kalan, extra = {}) => ({ kalan, cezalar: [], rekor: false, ...extra })

test('soru adresleri tekil, adrese uygun ve defterdeki bir bölüme bağlı', () => {
  const slugs = QUESTIONS.map((q) => q.slug)
  assert.equal(new Set(slugs).size, slugs.length)
  for (const q of QUESTIONS) {
    assert.match(q.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/)
    assert.ok(RULES.sections.some((s) => s.id === q.section), q.slug)
    assert.equal(questionFromPath(questionPath(q)), q)
    assert.equal(questionFromPath(`${questionPath(q)}/`), q)
    // Arama açıklaması olarak da kullanılır: kısa ve biçim işaretsiz.
    assert.ok(questionDescription(q).length >= 60 && questionDescription(q).length <= 260, q.slug)
    assert.ok(!questionDescription(q).includes('**'))
  }
  assert.equal(questionFromPath('/kurallar'), null)
  assert.equal(questionFromPath('/kurallar/olmayan-soru'), null)
})

test('cevaplardaki sayılar uygulamanın sabitlerinden ve hesabından gelir', () => {
  const kat = OZEL_BITIS_KAT
  assert.ok(bySlug('cifte-bitme-kac-puan').answer.includes(fmt(BITTI * kat)))
  assert.ok(bySlug('cifte-bitme-kac-puan').answer.includes(String(ACAMADI * kat)))
  assert.ok(questionHtml(bySlug('cifte-bitme-kac-puan')).includes(fmt(BITTI * KATSAYI_MAX)))
  assert.ok(bySlug('okeyle-bitme-kac-puan').answer.includes(fmt(BITTI * kat)))
  assert.ok(bySlug('elden-bitme-kac-puan').answer.includes(fmt(BITTI * kat)))
  assert.ok(bySlug('acamayana-kac-yazilir').answer.includes(`${ACAMADI} yazılır`))
  assert.ok(bySlug('okey-atmanin-cezasi').answer.includes(`${CEZA_ADIM} ceza`))
  assert.ok(bySlug('islek-atmanin-cezasi').answer.includes(`${CEZA_ADIM} ceza`))
  assert.ok(bySlug('elde-kalan-okey-kac-sayilir').answer.includes(`okey ${OKEY_KALAN} sayılır`))
  assert.ok(bySlug('rekor-siler-nedir').answer.includes(`${REKOR_SERI} ve üstüyle`))
  assert.ok(bySlug('rekor-siler-nedir').answer.includes(`${REKOR_CIFT} çiftle`))
  assert.ok(bySlug('rekor-siler-nedir').answer.includes(`${REKOR} düşülür`))
  assert.ok(bySlug('kacla-acilir').answer.includes(`en az ${ACMA_SERI} eden`))
  assert.ok(bySlug('kacla-acilir').answer.includes(`en az ${ACMA_CIFT} çiftle`))
  assert.ok(bySlug('attigin-tasla-acilirsa-ceza').answer.includes(`${CEZA_TEK_KAT} katı`))
  assert.ok(bySlug('attigin-tasla-acilirsa-ceza').answer.includes(`${CEZA_CIFT_KAT} katı`))

  // Cevaptaki örnekler uygulamanın eli hesaplayan fonksiyonuyla aynı sonucu verir.
  const cifte = { m: EL_MODELI, entries: { o1: entry(BITTI, { cift: true }), o2: entry(ACAMADI), o3: entry(30), o4: entry(30, { cift: true }) } }
  assert.equal(fmt(handScore(cifte, 'o1')), fmt(BITTI * kat))
  assert.equal(handScore(cifte, 'o2'), ACAMADI * kat)
  assert.equal(handScore(cifte, 'o4'), 30 * CIFT_ACAN_KAT * kat)
  assert.ok(bySlug('ciftten-acip-bitemeyen-kac-yer').blocks[0].list[1].includes(String(30 * CIFT_ACAN_KAT * kat)))
  const normal = { m: EL_MODELI, entries: { o1: entry(BITTI), o2: entry(30, { cift: true }), o3: entry(12), o4: entry(ACAMADI) } }
  assert.equal(handScore(normal, 'o2'), 30 * CIFT_ACAN_KAT)
  assert.ok(bySlug('ciftten-acip-bitemeyen-kac-yer').answer.includes(`${30 * CIFT_ACAN_KAT} yazılır`))
  assert.ok(bySlug('ciftten-acip-bitemeyen-kac-yer').answer.includes(`${CIFT_CEZA} ceza`))
})

test('soru dosyasında elle yazılmış puan değeri yok', () => {
  const source = readFileSync(new URL('../src/lib/questions.js', import.meta.url), 'utf8')
  // "101'de" gibi oyunun adı dışında, puan sabitlerinin değerleri kaynağa sayı olarak yazılmamalı.
  const stripped = source.replace(/101'de|101\\'de|101 okey|101 masadan/g, '')
  for (const n of [101, 202, 404, 808, 150, 260]) {
    assert.ok(!new RegExp(`(^|[^0-9A-Za-z_])${n}([^0-9]|$)`).test(stripped), `kaynakta elle yazılmış ${n} var`)
  }
})

test('cevaplar kural defteriyle aynı cümleleri kullanır, deftere girmemiş kural içermez', () => {
  const md = rulesMarkdown().replace(/\*\*/g, '')
  // Defterden birebir alınan cümleler defter değişirse burada da değişmeli.
  for (const sentence of [
    'Çiftten açan oyuncu sonradan yerdeki serilere taş işleyebilir ve yeni çift açabilir; yeni seri açamaz.',
    'Bir oyuncuya bir elde en fazla bir rekor yazılır.',
    'Okey attığı fark edilip söylenirse atana ceza yazılır ve o okeyi kimse alamaz.',
    'Bir oyuncu aynı elde birden fazla ceza alabilir; her ceza ayrı yazılır ve hepsi toplanır.',
    'Çifte bitiş ile elden bitiş birlikte olamaz.',
  ]) {
    assert.ok(md.includes(sentence), `defterde yok: ${sentence}`)
    assert.ok(QUESTIONS.some((q) => questionHtml(q).includes(sentence)), `sorularda yok: ${sentence}`)
  }
})

test('statik soru sayfası: başlık, açıklama, adres, soru-cevap verisi ve içerik', () => {
  for (const q of QUESTIONS) {
    const page = questionPage(indexHtml, q)
    assert.ok(page.includes(`<h1 class="rules-title" id="bas">`), q.slug)
    assert.ok(page.includes('class="rules-answer"'))
    assert.ok(page.includes('<script type="module"'))
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(page)[1])
    assert.equal(data['@type'], 'FAQPage')
    assert.equal(data.mainEntity[0].name, q.title)
    assert.deepEqual(data, questionJsonLd(q))
    // Başka sorulara ve deftere bağlantı var; kendine yok.
    const html = questionHtml(q)
    assert.ok(html.includes(`href="/kurallar#${q.section}"`))
    assert.ok(!html.includes(`href="${questionPath(q)}"`))
    assert.equal((html.match(/href="\/kurallar\/[a-z0-9-]+"/g) || []).length, QUESTIONS.length - 1)
    assert.ok(questionTitle(q).startsWith(q.title))
  }
})

test('site haritası ve kural defteri bütün sorulara bağlanır', () => {
  const map = sitemapXml()
  const rules = rulesPage(indexHtml)
  for (const q of QUESTIONS) {
    assert.ok(map.includes(`<loc>${SITE_URL}${questionPath(q)}</loc>`), q.slug)
    assert.ok(rules.includes(`href="${questionPath(q)}"`), q.slug)
    assert.ok(questionsIndexHtml().includes(q.title.replace(/'/g, "'")))
  }
})
