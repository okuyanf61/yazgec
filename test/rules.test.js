import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EXAMPLES, KATSAYI_TABLOSU, RULES, askPrompt, fmt, rulesHtml, rulesMarkdown, sectionHeading } from '../src/lib/rules.js'
import {
  ACAMADI,
  BITTI,
  CEZA_ADIM,
  CEZA_CIFT_KAT,
  CEZA_MAX,
  CEZA_MIN,
  CEZA_TEK_KAT,
  CIFT_ACAN_KAT,
  CIFT_CEZA,
  CIFT_CEZA_ESIK,
  KATSAYI_MAX,
  OKEY_KALAN,
  OZEL_BITIS_KAT,
  ACMA_CIFT,
  ACMA_SERI,
  REKOR,
  REKOR_CIFT,
  REKOR_SERI,
  TAS_MAX,
  handScore,
  isValidCeza,
  validateHand,
} from '../src/lib/scoring.js'

const md = rulesMarkdown()
const html = rulesHtml()

test('kural defteri puan değerlerini uygulamanın sabitlerinden alır', () => {
  for (const text of [md, html]) {
    assert.ok(text.includes(`${fmt(BITTI)} × katsayı`))
    assert.ok(text.includes(`${ACAMADI} × katsayı`))
    assert.ok(text.includes(`Elde kalan × ${CIFT_ACAN_KAT} × katsayı`))
    assert.ok(text.includes(`${CEZA_MIN} ile ${CEZA_MAX} arasında`))
    assert.ok(text.includes(`${CEZA_TEK_KAT} ile ${TAS_MAX * CEZA_TEK_KAT} arası`))
    assert.ok(text.includes(`${CEZA_CIFT_KAT} ile ${TAS_MAX * CEZA_CIFT_KAT} arası`))
    assert.ok(text.includes(`${REKOR_SERI} ve üstüyle`))
    assert.ok(text.includes(`${REKOR_CIFT} çiftle`))
  }
  assert.match(md, new RegExp(`puanından \\*\\*${REKOR}\\*\\* düşülür`))
  assert.ok(md.includes(`Her biri **${CEZA_ADIM}** cezadır`))
  assert.ok(md.includes(`okeyin sahibine **${CEZA_ADIM}** ceza yazılır`))
  assert.ok(md.includes(`atana ${CEZA_ADIM} yerine`))
  assert.match(md, new RegExp(`en az \\*\\*${ACMA_SERI}\\*\\* eden perlerle`))
  assert.match(md, new RegExp(`en az \\*\\*${ACMA_CIFT} çiftle\\*\\*`))
  assert.match(md, new RegExp(`Elde kalan okey \\*\\*${OKEY_KALAN}\\*\\* sayılır`))
})

test('defterdeki katsayı tablosu uygulamanın hesabıyla satır satır aynıdır', () => {
  assert.deepEqual(KATSAYI_TABLOSU.map((r) => r.kat), [1, 2, KATSAYI_MAX])
  assert.ok(md.includes(`En yüksek katsayı ${KATSAYI_MAX}'tür`))
  // Çifte + elden birlikte olmadığı için 8 katı ve karşılıkları defterde yer almaz.
  assert.ok(!md.includes(String(ACAMADI * 8)) && !md.includes(fmt(BITTI * 8)))
  const flagSets = [{}, { cift: true }, { cift: true, okey: true }]
  KATSAYI_TABLOSU.forEach((row, i) => {
    const hand = {
      m: 2,
      entries: {
        o1: { kalan: BITTI, cezalar: [], rekor: false, ...flagSets[i] },
        o2: { kalan: ACAMADI, cezalar: [], rekor: false },
      },
    }
    assert.equal(handScore(hand, 'o1'), row.biten)
    assert.equal(handScore(hand, 'o2'), row.acamayan)
    assert.equal(row.kat, OZEL_BITIS_KAT ** row.ozel)
    assert.ok(md.includes(`| ${row.kat} | ${fmt(row.biten)} | ${row.acamayan} |`), `satır ${i}`)
  })
})

test('kural defterinin kaynağında puan değerleri elle yazılmamıştır', () => {
  // Sabitlerden biri değişirse defter de değişmeli: kaynak dosyada bu sayılar düz metin olarak geçmez.
  // (Oyunun adı olan "101" ve örnekteki taş puanları hariç.)
  const source = readFileSync(new URL('../src/lib/rules.js', import.meta.url), 'utf8')
    .replace(/\/\/.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/101 (okey|dört|masadan)/g, '')
  for (const n of [Math.abs(BITTI), ACAMADI, ACAMADI * KATSAYI_MAX, CEZA_MAX, REKOR_SERI]) {
    assert.ok(!new RegExp(`(^|[^\\d])${n}([^\\d]|$)`).test(source), `kaynakta elle yazılmış ${n} var`)
  }
})

test('örnek ellerin sonuçları uygulamanın hesabıyla aynıdır ve girilebilir ellerdir', () => {
  const players = ['o1', 'o2', 'o3', 'o4'].map((id) => ({ id, name: id }))
  for (const ex of EXAMPLES) {
    for (const row of ex.rows) {
      assert.equal(row.score, handScore(ex.hand, row.id))
      assert.ok(md.includes(`| ${row.formula} |`), `${row.name}: ${row.formula}`)
      assert.ok(row.formula.endsWith(fmt(row.score)))
    }
    // Örnek el, el girişinin doğrulamasından hatasız geçer ve aynı kayıtları verir.
    const checked = validateHand(ex.hand.entries, players)
    assert.deepEqual(checked.errors, [])
    assert.deepEqual(checked.entries, ex.hand.entries)
  }
  assert.deepEqual(EXAMPLES[0].rows.map((r) => r.score), [BITTI, 40 + CEZA_ADIM, 25 - REKOR, 30 * CIFT_ACAN_KAT])
  assert.equal(EXAMPLES[1].katsayi, 4)
  assert.deepEqual(EXAMPLES[1].rows.map((r) => r.score), [BITTI * 4, 12 * 4, 105 * CIFT_ACAN_KAT * 4 + CIFT_CEZA, ACAMADI * 4 + 50])
})

test('düz metin ve sayfa aynı içeriği taşır', () => {
  const words = (text) =>
    text
      .replace(/<[^>]+>/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/[|#*-]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .join(' ')
  assert.equal(words(html), words(md))
  for (const section of RULES.sections) {
    assert.ok(md.includes(`## ${sectionHeading(section)}`))
    assert.ok(md.includes(`- ${sectionHeading(section)}\n`), 'içindekiler')
    assert.ok(html.includes(`<a href="#${section.id}">`), 'içindekiler bağlantısı')
    assert.ok(html.includes(`id="${section.id}"`))
  }
})

test('düz metin düz metindir', () => {
  assert.ok(md.startsWith('# '))
  assert.ok(!/<[a-z]/i.test(md))
  assert.ok(md.endsWith('\n'))
})

test('"Kurala sor" metni soruyu, kaynağı ve kuralların tamamını içerir', () => {
  const text = askPrompt({ origin: 'https://ornek.test', question: '  Eşim bitti, cezam yazılır mı? ' })
  assert.ok(text.includes('Sorum: Eşim bitti, cezam yazılır mı?'))
  assert.ok(text.includes('https://ornek.test/kurallar.md'))
  assert.ok(text.includes('yalnızca bu kurallara göre'))
  for (const section of RULES.sections) assert.ok(text.includes(section.title))
  assert.ok(text.includes(`${ACAMADI} × katsayı`))
  assert.ok(askPrompt({ origin: 'https://ornek.test' }).includes('(sorunu buraya yaz)'))
})

test('defterdeki cezalar uygulamada girilebilir: taşın 10 ve 20 katı ceza listesine sığar', () => {
  for (let tas = 1; tas <= TAS_MAX; tas++) {
    assert.ok(isValidCeza(tas * CEZA_TEK_KAT), `tek açış, taş ${tas}`)
    assert.ok(isValidCeza(tas * CEZA_CIFT_KAT), `çift açış, taş ${tas}`)
  }
  assert.equal(TAS_MAX * CEZA_CIFT_KAT, CEZA_MAX)
  assert.equal(CEZA_TEK_KAT, CEZA_MIN)
})

const sectionText = (id) => {
  const section = RULES.sections.find((x) => x.id === id)
  const start = md.indexOf(`## ${sectionHeading(section)}`)
  const next = md.indexOf('\n## ', start + 1)
  return md.slice(start, next < 0 ? undefined : next)
}

test('cezalar ikiye ayrılır: her oyunda geçerli olanlar ve yalnızca cezalı oyundakiler', () => {
  const ceza = sectionText('ceza')
  const her = ceza.slice(ceza.indexOf('### Her oyunda geçerli cezalar'), ceza.indexOf('### Yalnızca cezalı oyunda'))
  const cezali = ceza.slice(ceza.indexOf('### Yalnızca cezalı oyunda'), ceza.indexOf('### Okey atılırsa'))
  for (const ad of ['İşlek atmak', 'Okey atmak', 'Yanlış açmak', 'Atacak taşı kalmamak']) {
    assert.ok(her.includes(`**${ad}:**`), ad)
    assert.ok(!cezali.includes(`**${ad}:**`), ad)
  }
  for (const ad of ['Okeyin alınması', 'Attığın taşla açılması', `Çiftten açıp ${CIFT_CEZA_ESIK} ve üstü kalmak`]) {
    assert.ok(cezali.includes(`**${ad}:**`), ad)
    assert.ok(!her.includes(`**${ad}:**`), ad)
  }
  assert.ok(cezali.includes('Cezasız oyunda bu üç ceza yoktur'))
  assert.ok(cezali.includes(`ayrıca **${CIFT_CEZA}** ceza yer`))
  assert.ok(cezali.includes('Katlanmadan önceki ham toplama bakılır'))
  // Yanlış açmak tek tanımdır: eksik indirip yeniden dizerek barajı tutturan ceza yemez.
  assert.ok(her.includes('barajı tutturamadan (eksik) açıp sırasını bitirmek'))
  assert.ok(her.includes('barajı tutturarak yeniden açan oyuncu ceza yemez'))
  assert.ok(!md.includes('açmaya kalkmak'))
  assert.ok(!md.includes('İndirip geri toplayıp açmamak'))
  // Genel kural: ceza fark edilip söylenirse yazılır.
  assert.ok(ceza.includes('Sıradaki oyuncu ortadan taş çektiği ya da atılan taşı aldığı anda o ceza artık yazılmaz'))
  assert.ok(sectionText('cesitler').includes('Cezasız oyunda yalnızca "her oyunda geçerli cezalar" yazılır'))
  assert.ok(sectionText('cesitler').includes('### Katlama (yalnızca katlamalı oyunda)'))
  assert.ok(md.includes('puana bir etkisi yoktur'))
})

test('bekleyen konu kalmadı: elden bitiş, gösterge ödülü ve kimsenin açamadığı el defterde', () => {
  const bitis = sectionText('bitis')
  assert.ok(bitis.includes('kimse açmamışken tek seferde açıp bitmek'))
  assert.ok(bitis.includes('Başkaları açmışken tek seferde açıp bitmek elden bitiş değildir, normal bitiştir'))
  assert.ok(bitis.includes('**en az bir oyuncu açtıysa** herkese elinde kalan yazılır'))
  assert.ok(bitis.includes('Bunun tek istisnası: **hiç kimse açamadan**'))
  assert.ok(bitis.includes('el sayılmaz, kimseye bir şey yazılmaz ve taşlar yeniden dağıtılır'))
  assert.ok(bitis.includes('11 çift eder ve atacak taşı kalmaz'))
  assert.ok(sectionText('taslar').includes('Gösterge göstermenin puan ödülü yoktur'))
  assert.ok(!md.includes('henüz yazılmadı'))
  assert.ok(sectionText('eksik').includes('masanın kararı geçerlidir'))
})

test('defter masaya özgü kuralları genel kurallardan ayırır', () => {
  assert.ok(md.includes('Bu defter belirli bir masanın kurallarını esas alır'))
  assert.ok(sectionText('puan').includes('"siler" diye de bilinir'))
  assert.ok(sectionText('parti').includes('bu defterin esas aldığı masanın kuralıdır'))
})

test('açamayana 202 × katsayı yazılır, o elde aldığı ceza katlanmadan eklenir', () => {
  assert.ok(md.includes(`${ACAMADI} yazılır (katsayıyla çarpılır)`))
  const ece = EXAMPLES[1].rows.find((r) => r.id === 'o4')
  assert.equal(ece.score, ACAMADI * 4 + 50)
  assert.equal(ece.formula, `${ACAMADI} × 2 × 2 + 50 = ${ACAMADI * 4 + 50}`)
})

test('"Kurala sor" metni oyun çeşidi bilinmiyorsa sorulmasını ister', () => {
  const text = askPrompt({ origin: 'https://ornek.test' })
  assert.ok(text.includes('cezalı ya da cezasız, katlamalı ya da katlamasız'))
  assert.ok(text.includes('önce bana hangisini oynadığımızı sor'))
})

test('gösterge, okey atma ve geri alma kuralları sahibinin anlattığı gibidir', () => {
  const taslar = sectionText('taslar')
  assert.ok(taslar.includes('### Gösterge göstermek'))
  assert.ok(taslar.includes('açış için gereken çiftlerden biri sayılır'))
  const ceza = sectionText('ceza')
  assert.ok(ceza.includes('### Okey atılırsa'))
  // Bir atışta ya ceza yazılır ya taş alınır.
  assert.ok(ceza.includes('Bir atışta ya ceza yazılır ya taş alınır; ikisi birden olmaz'))
  assert.ok(ceza.includes('ceza yazılır ve o okeyi kimse alamaz'))
  assert.ok(ceza.includes('Kimse bir şey demeden sıradaki oyuncu okeyi alırsa ceza düşer'))
  assert.ok(ceza.includes('normal bir taş olarak kullanır'))
  const akis = sectionText('akis')
  assert.ok(akis.includes('Açmış oyuncu da yandan aldığı taşı o sırada kullanmak zorundadır'))
  assert.ok(akis.includes('Atana ceza yazılan taş alınamaz'))
  assert.ok(ceza.includes('okeyle bitiştir'))
  // Birden fazla taş geri toplanabilir; ceza, toplayıp açmadan sırayı bitirene yazılır.
  assert.ok(sectionText('isleme').includes('birden fazla da olsa, geri toplayıp yeniden dizebilir; ceza yazılmaz'))
  assert.ok(!md.includes('yalnızca son konan taş'))
})

test('"Kurala sor" metni oyunun çeşidini biliyorsa yazar; katlamayı sormaya devam eder', () => {
  const cezali = askPrompt({ origin: 'https://ornek.test', cezali: true })
  assert.ok(cezali.includes('Bu masa cezalı oynuyor.'))
  assert.ok(cezali.includes('katlamalı ya da katlamasız'))
  assert.ok(!cezali.includes('cezalı ya da cezasız,'))
  assert.ok(askPrompt({ origin: 'https://ornek.test', cezali: false }).includes('Bu masa cezasız oynuyor.'))
  // Çeşit bilinmiyorsa (kural sayfasından) ikisini de sorar.
  assert.ok(askPrompt({ origin: 'https://ornek.test' }).includes('cezalı ya da cezasız, katlamalı ya da katlamasız'))
})
