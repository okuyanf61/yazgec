// Tek kural sayfaları: insanların tek tek aradığı sorular ("çifte biten kaç yazar?") için
// kendi adresi ve başlığı olan kısa cevap sayfaları (/kurallar/<slug>).
//
// Yeni kural içermez: her cevap kural defterinde (rules.js) yazanın kısa halidir ve sayılar
// puan hesabının sabitlerinden gelir. Deftere girmemiş bir kural buraya da girmez.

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
  CIFT_CEZA_ESIK,
  KATSAYI_MAX,
  OKEY_KALAN,
  OZEL_BITIS_KAT,
  REKOR,
  REKOR_CIFT,
  REKOR_SERI,
  TAS_MAX,
} from './scoring.js'
import { SITE_NAME } from './site.js'
import { KATSAYI_TABLOSU, RULES, RULES_PATH, blocksHtml, esc, fmt, inline, plain, sectionHeading } from './rules.js'

const KAT = OZEL_BITIS_KAT
const ORNEK_KALAN = 30

const katsayiTablosu = {
  table: {
    head: ['Özel bitiş sayısı', 'Katsayı', 'Biten', 'Açamayan'],
    rows: KATSAYI_TABLOSU.map((row) => [
      row.ozel === 0 ? 'Yok (normal bitiş)' : String(row.ozel),
      String(row.kat),
      fmt(row.biten),
      String(row.acamayan),
    ]),
  },
}

/** Tek özel bitişte (katsayı 2) kime ne yazıldığı. */
const tekOzelBitis = {
  table: {
    head: ['Oyuncu', 'Yazılan puan'],
    rows: [
      ['Biten', fmt(BITTI * KAT)],
      ['Açamayan', String(ACAMADI * KAT)],
      ['Açıp bitemeyen', `Elde kalan × ${KAT}`],
      ['Çiftten açıp bitemeyen', `Elde kalan × ${CIFT_ACAN_KAT} × ${KAT}`],
    ],
  },
}

/** Elden bitişte kime ne yazıldığı: kimse açmamış olduğu için "açıp bitemeyen" satırı oluşamaz. */
const eldenBitis = {
  table: {
    head: ['Oyuncu', 'Yazılan puan'],
    rows: [
      ['Elden biten', fmt(BITTI * KAT)],
      ['Açamayan (öbür oyuncular)', String(ACAMADI * KAT)],
      ['Eşli oyunda bitenin eşi', '0'],
    ],
  },
}

const katlanmaz = '**Ceza ve rekor katlanmaz:** katsayı ne olursa olsun olduğu gibi eklenir ya da düşülür.'

/**
 * Sorular. slug: adres; title: sorunun kendisi (sayfa başlığı); answer: tek paragraflık cevap
 * (arama açıklaması da budur); blocks: ayrıntı (defterdeki blok biçimi); section: defterdeki bölüm.
 */
export const QUESTIONS = [
  {
    slug: 'cifte-bitme-kac-puan',
    title: '101\'de çifte biten kaç yazar?',
    answer: `Çifte biten oyuncuya ${fmt(BITTI * KAT)} yazılır. Çifte bitiş katsayıyı ${KAT} yapar: masadaki herkesin elinde kalan ${KAT} ile çarpılır, açamayana ${ACAMADI * KAT} yazılır.`,
    section: 'bitis',
    blocks: [
      { p: '**Çifte bitiş**, çiftten açmış oyuncunun bitmesidir. O elde herkese şunlar yazılır:' },
      tekOzelBitis,
      {
        list: [
          `Çifte biten son taş olarak okeyi attıysa iki özel bitiş birleşir ve katsayı ${KATSAYI_MAX} olur: bitene ${fmt(BITTI * KATSAYI_MAX)}, açamayana ${ACAMADI * KATSAYI_MAX}.`,
          'Çifte bitiş ile elden bitiş birlikte olamaz.',
          katlanmaz,
        ],
      },
    ],
  },
  {
    slug: 'okeyle-bitme-kac-puan',
    title: '101\'de okeyle biten kaç yazar?',
    answer: `Son taş olarak okeyi atıp biten oyuncuya ${fmt(BITTI * KAT)} yazılır ve katsayı ${KAT} olur: herkesin elinde kalan ${KAT} ile çarpılır, açamayana ${ACAMADI * KAT} yazılır.`,
    section: 'bitis',
    blocks: [
      { p: '**Okeyle bitiş**, son taş olarak okeyi atarak bitmektir. Ceza değildir; özel bitiştir.' },
      tekOzelBitis,
      {
        list: [
          `Okeyle bitiş çifte bitişle ya da elden bitişle birleşirse katsayı ${KATSAYI_MAX} olur: bitene ${fmt(BITTI * KATSAYI_MAX)}, açamayana ${ACAMADI * KATSAYI_MAX}.`,
          `El bitmeden okeyi atmak ise cezadır (${CEZA_ADIM}).`,
          katlanmaz,
        ],
      },
    ],
  },
  {
    slug: 'elden-bitme-kac-puan',
    title: '101\'de elden biten kaç yazar?',
    answer: `Elden biten oyuncuya ${fmt(BITTI * KAT)} yazılır ve katsayı ${KAT} olur: açamayana ${ACAMADI * KAT} yazılır. Elden bitiş, kimse açmamışken tek seferde açıp bitmektir.`,
    section: 'bitis',
    blocks: [
      {
        list: [
          `**Elden bitiş:** kimse açmamışken tek seferde açıp bitmek. Elden biten de seriden en az ${ACMA_SERI} ile açmış olmalıdır.`,
          'Başkaları açmışken tek seferde açıp bitmek elden bitiş değildir, normal bitiştir.',
          `Elden biten son taş olarak okeyi attıysa katsayı ${KATSAYI_MAX} olur: bitene ${fmt(BITTI * KATSAYI_MAX)}, açamayana ${ACAMADI * KATSAYI_MAX}.`,
          'Elden bitiş ile çifte bitiş birlikte olamaz.',
        ],
      },
      eldenBitis,
    ],
  },
  {
    slug: 'acamayana-kac-yazilir',
    title: '101\'de açamayana kaç yazılır?',
    answer: `Açamayan oyuncuya ${ACAMADI} yazılır; el özel bitişle bittiyse katsayıyla çarpılır (${ACAMADI * KAT} ya da ${ACAMADI * KATSAYI_MAX}). "Açamadı" diye ayrı bir ceza yoktur.`,
    section: 'puan',
    blocks: [
      katsayiTablosu,
      {
        list: [
          'Açamayan oyuncu o elde başka bir ceza aldıysa o ceza ayrıca eklenir; ceza katlanmaz.',
          `Ortadaki taşlar bitince en az bir oyuncu açtıysa açamayana yine ${ACAMADI} yazılır.`,
          'Hiç kimse açamadan ortadaki taşlar biterse el sayılmaz, kimseye bir şey yazılmaz.',
          `Çiftten açıp elinde tam ${ACAMADI} kalan oyuncu açamamış sayılmaz: çiftten açan gibi yazılır (${ACAMADI} × ${CIFT_ACAN_KAT}, cezalı oyunda ayrıca ${CIFT_CEZA}).`,
        ],
      },
    ],
  },
  {
    slug: 'ciftten-acip-bitemeyen-kac-yer',
    title: 'Çiftten açıp bitemeyen kaç yer?',
    answer: `Çiftten açıp bitemeyen oyuncu elinde kalanın ${CIFT_ACAN_KAT} katını yer: elinde ${ORNEK_KALAN} kaldıysa ${ORNEK_KALAN * CIFT_ACAN_KAT} yazılır. Cezalı oyunda elinde ${CIFT_CEZA_ESIK} ya da üstü kaldıysa ayrıca ${CIFT_CEZA} ceza yer.`,
    section: 'puan',
    blocks: [
      {
        list: [
          `Bu ${CIFT_ACAN_KAT} kat, bitiş türünden bağımsızdır; rakibi bitse de bitmese de uygulanır.`,
          `El özel bitişle bittiyse ikisi çarpılır: katsayı ${KAT} olan elde elinde ${ORNEK_KALAN} kalan çift açmış oyuncuya ${ORNEK_KALAN * CIFT_ACAN_KAT * KAT} yazılır.`,
          `**Cezalı oyunda:** elinde kalanların toplamı (katlanmadan önce) ${CIFT_CEZA_ESIK} ya da üstüyse ayrıca ${CIFT_CEZA} ceza yazılır. Cezasız oyunda bu ceza yoktur.`,
          `Elde kalan okey ${OKEY_KALAN} sayılır.`,
        ],
      },
    ],
  },
  {
    slug: 'okey-atmanin-cezasi',
    title: '101\'de okey atmanın cezası kaç?',
    answer: `Okeyi atan oyuncu ${CEZA_ADIM} ceza yer; açmış olsun olmasın, cezalı oyunda da cezasız oyunda da. Ceza, fark edilip söylenirse yazılır.`,
    section: 'ceza',
    blocks: [
      {
        list: [
          'Okey attığı fark edilip söylenirse atana ceza yazılır ve o okeyi kimse alamaz.',
          'Kimse bir şey demeden sıradaki oyuncu okeyi alırsa ceza düşer. Alan oyuncu onu okey gibi değil, üstündeki sayı ve renkle normal bir taş olarak kullanır.',
          `Alan oyuncu o taşla açarsa: cezalı oyunda atana ${CEZA_ADIM} yerine taşın sayısının ${CEZA_TEK_KAT} ya da ${CEZA_CIFT_KAT} katı ceza yazılır; cezasız oyunda hiçbir şey yazılmaz.`,
          'Son taş olarak okeyi atıp bitmek ceza değildir; okeyle bitiştir.',
        ],
      },
    ],
  },
  {
    slug: 'islek-atmanin-cezasi',
    title: '101\'de işlek atmanın cezası kaç?',
    answer: `İşlek atan oyuncu ${CEZA_ADIM} ceza yer. İşlek, yerdeki bir seriye işlenebilecek taştır; açmamış oyuncu için de geçerlidir, cezalı oyunda da cezasız oyunda da yazılır.`,
    section: 'ceza',
    blocks: [
      {
        list: [
          'Ceza, fark edilip söylenirse yazılır. Sıradaki oyuncu ortadan taş çektiği ya da atılan taşı aldığı anda o ceza artık yazılmaz.',
          'Bir atışta ya ceza yazılır ya taş alınır; ikisi birden olmaz. İşlek attığı söylenen oyuncunun taşını sıradaki oyuncu alamaz.',
          'Ceza oyuncunun o eldeki puanına eklenir; katlanmaz.',
        ],
      },
    ],
  },
  {
    slug: 'elde-kalan-okey-kac-sayilir',
    title: '101\'de elde kalan okey kaç sayılır?',
    answer: `Elde kalan okey ${OKEY_KALAN} sayılır. Elde kalan, oyuncunun elinde kalan taşların sayılarının toplamıdır; okey bu toplama ${OKEY_KALAN} olarak girer.`,
    section: 'puan',
    blocks: [
      {
        list: [
          'Elde kalan toplam, el özel bitişle bittiyse katsayıyla çarpılır.',
          `Çiftten açıp bitemeyen oyuncunun elinde kalanı ayrıca ${CIFT_ACAN_KAT} ile çarpılır.`,
        ],
      },
    ],
  },
  {
    slug: 'ceza-puanlari',
    title: '101 okey ceza puanları',
    answer: `101'de cezaların çoğu ${CEZA_ADIM} puandır: işlek atmak, okey atmak, yanlış açmak ve atacak taşı kalmamak. Cezalı oyunda üç ceza daha vardır. Ceza katlanmaz, oyuncunun o eldeki puanına olduğu gibi eklenir.`,
    section: 'ceza',
    blocks: [
      {
        table: {
          head: ['Ceza', 'Hangi oyunda', 'Tutar'],
          rows: [
            ['İşlek atmak', 'Her oyunda', String(CEZA_ADIM)],
            ['Okey atmak', 'Her oyunda', String(CEZA_ADIM)],
            ['Yanlış açmak', 'Her oyunda', String(CEZA_ADIM)],
            ['Atacak taşı kalmamak', 'Her oyunda', String(CEZA_ADIM)],
            ['Yerdeki okeyinin rakip tarafından alınması', 'Yalnızca cezalı', String(CEZA_ADIM)],
            [
              'Attığın taşla rakibin açması',
              'Yalnızca cezalı',
              `Taşın ${CEZA_TEK_KAT} katı (seri), ${CEZA_CIFT_KAT} katı (çift)`,
            ],
            [`Çiftten açıp elinde ${CIFT_CEZA_ESIK} ve üstü kalmak`, 'Yalnızca cezalı', String(CIFT_CEZA)],
          ],
        },
      },
      {
        list: [
          'Ceza, fark edilip söylenirse yazılır. Sıradaki oyuncu ortadan taş çektiği ya da atılan taşı aldığı anda o ceza artık yazılmaz.',
          'Bir oyuncu aynı elde birden fazla ceza alabilir; her ceza ayrı yazılır ve hepsi toplanır.',
          `Açamayana ayrı bir ceza yoktur; ${ACAMADI} yazılır.`,
        ],
      },
    ],
  },
  {
    slug: 'attigin-tasla-acilirsa-ceza',
    title: 'Attığın taşla rakip açarsa kaç ceza yazılır?',
    answer: `Cezalı oyunda, açmamış bir rakip senin attığın taşla açarsa ceza yersin: rakip seriyle açtıysa taşın sayısının ${CEZA_TEK_KAT} katı, çiftle açtıysa ${CEZA_CIFT_KAT} katı. Cezasız oyunda bu ceza yoktur.`,
    section: 'ceza',
    blocks: [
      {
        table: {
          head: ['Rakip nasıl açtı', 'Ceza', 'Aralık'],
          rows: [
            ['Seriyle', `Taşın sayısı × ${CEZA_TEK_KAT}`, `${CEZA_TEK_KAT} ile ${TAS_MAX * CEZA_TEK_KAT} arası`],
            ['Çiftle', `Taşın sayısı × ${CEZA_CIFT_KAT}`, `${CEZA_CIFT_KAT} ile ${TAS_MAX * CEZA_CIFT_KAT} arası`],
          ],
        },
      },
      { list: ['Ceza oyuncunun o eldeki puanına eklenir; katlanmaz.'] },
    ],
  },
  {
    slug: 'rekor-siler-nedir',
    title: '101\'de rekor (siler) nedir, kaç düşer?',
    answer: `Seriden ${REKOR_SERI} ve üstüyle ya da ${REKOR_CIFT} çiftle açan oyuncu rekor yapmış olur; o eldeki puanından ${REKOR} düşülür. Rekor "siler" diye de bilinir.`,
    section: 'puan',
    blocks: [
      {
        list: [
          'Rekor katlanmaz: katsayı ne olursa olsun olduğu gibi düşülür.',
          'Rekor, elde kalan puandan ayrı işlenir: oyuncu o eli bitiremese de rekoru sayılır.',
          'Bir oyuncuya bir elde en fazla bir rekor yazılır.',
          'Rekor bu masanın kuralıdır; başka masalarda olmayabilir ya da farklı olabilir.',
        ],
      },
    ],
  },
  {
    slug: 'kacla-acilir',
    title: '101\'de kaçla açılır, kaç çiftle açılır?',
    answer: `Seriden açan, tek seferde toplamı en az ${ACMA_SERI} eden perlerle açar. Çiftten açan en az ${ACMA_CIFT} çiftle açar. İkisi karıştırılmaz.`,
    section: 'acma',
    blocks: [
      {
        list: [
          'Çiftten açan oyuncu sonradan yerdeki serilere taş işleyebilir ve yeni çift açabilir; yeni seri açamaz.',
          'Katlamalı oyunda açacak oyuncu, o elde rakibinin yaptığı en yüksek açışı geçmek zorundadır; seri ve çift ayrı ölçülür.',
          `Seriden ${REKOR_SERI} ve üstüyle ya da ${REKOR_CIFT} çiftle açan rekor yapar ve puanından ${REKOR} düşülür.`,
        ],
      },
    ],
  },
]

export const questionPath = (q) => `${RULES_PATH}/${q.slug}`

/** Adresten soru: /kurallar/<slug> (sondaki eğik çizgi olsa da). Yoksa null. */
export function questionFromPath(path) {
  const m = /^\/kurallar\/([a-z0-9-]+)\/?$/.exec(path)
  return (m && QUESTIONS.find((q) => q.slug === m[1])) || null
}

/** Arama açıklaması: cevabın düz metni. */
export const questionDescription = (q) => plain(q.answer)

const sectionOf = (q) => RULES.sections.find((s) => s.id === q.section)

/** Soru sayfasının içeriği (HTML). Hem ekranda hem derlemede üretilen statik sayfada kullanılır. */
export function questionHtml(q) {
  const section = sectionOf(q)
  const others = QUESTIONS.filter((o) => o !== q)
  return [
    `<p class="rules-crumb"><a href="${RULES_PATH}">Kural defteri</a></p>`,
    `<h1 class="rules-title" id="bas">${esc(q.title)}</h1>`,
    `<p class="rules-answer">${inline(q.answer)}</p>`,
    blocksHtml(q.blocks),
    `<p class="rules-intro">Bu cevap bu defterin esas aldığı masanın kurallarına göredir; 101 masadan masaya değişir. Ayrıntısı: <a href="${RULES_PATH}#${section.id}">${esc(sectionHeading(section))}</a>.</p>`,
    `<p class="rules-cta">Bunu her elde elle hesaplamana gerek yok: ${esc(SITE_NAME)} katsayıyı ve cezayı kendisi hesaplar. <a href="/">Skor tut</a></p>`,
    `<nav class="rules-toc" aria-labelledby="baska-sorular"><h2 id="baska-sorular">Başka sorular</h2><ul>`,
    ...others.map((o) => `<li><a href="${questionPath(o)}">${esc(o.title)}</a></li>`),
    '</ul></nav>',
  ].join('\n')
}

/** Kural defterinin altına eklenen soru listesi (HTML). */
export function questionsIndexHtml() {
  return [
    '<nav class="rules-toc rules-questions" aria-labelledby="sik-sorulanlar"><h2 id="sik-sorulanlar">Sık sorulanlar</h2><ul>',
    ...QUESTIONS.map((q) => `<li><a href="${questionPath(q)}">${esc(q.title)}</a></li>`),
    '</ul></nav>',
  ].join('\n')
}

/** Arama motorları için soru-cevap verisi (schema.org FAQPage). */
export const questionJsonLd = (q) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: q.title,
      acceptedAnswer: { '@type': 'Answer', text: questionDescription(q) },
    },
  ],
})
