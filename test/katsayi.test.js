import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ACAMADI,
  BITTI,
  CEZA_ADIM,
  CIFTE_BITTI,
  CIFT_CEZA,
  CIFT_CEZA_ESIK,
  ciftCezaApplies,
  EL_MODELI,
  KATSAYI_MAX,
  REKOR,
  handFormula,
  handKatsayi,
  handLines,
  handParts,
  handScore,
  partiPlayerTotals,
  sessionResult,
  validateHand,
} from '../src/lib/scoring.js'
import { addHand, createSession, isCezali, setCezali, updateHand } from '../src/lib/session.js'
import { playerStats, sideStats } from '../src/lib/stats.js'
import { sides } from '../src/lib/scoring.js'
import { cleanSession, tryCleanSession } from '../src/lib/wire.js'
import { handleApi } from '../worker/api.js'
import { newShareId, newShareKey } from '../src/lib/share.js'
import { fakeD1 } from './helpers.js'

const e = (kalan, extra = {}) => ({ kalan, cezalar: [], rekor: false, ...extra })
const hand = (o1, o2, o3, o4) => ({ id: 'e1', m: EL_MODELI, entries: { o1, o2, o3, o4 } })
const legacy = (o1, o2, o3, o4) => ({ id: 'e1', entries: { o1, o2, o3, o4 } })
const scores = (h) => ['o1', 'o2', 'o3', 'o4'].map((id) => handScore(h, id))
const players = [
  { id: 'o1', name: 'Ali' },
  { id: 'o2', name: 'Veli' },
  { id: 'o3', name: 'Can' },
  { id: 'o4', name: 'Ece' },
]
const TEAMS = [
  ['o1', 'o3'],
  ['o2', 'o4'],
]

test('normal bitiş: katsayı 1, puanlar olduğu gibi', () => {
  const h = hand(e(BITTI), e(40), e(25), e(ACAMADI))
  assert.equal(handKatsayi(h), 1)
  assert.deepEqual(scores(h), [-101, 40, 25, 202])
})

test('tek özel bitiş katsayıyı 2 yapar: çifte, okeyle ya da elden', () => {
  for (const flag of ['cift', 'okey', 'elden']) {
    const h = hand(e(BITTI, { [flag]: true }), e(30), e(ACAMADI), e(ACAMADI))
    assert.equal(handKatsayi(h), 2, flag)
    assert.deepEqual(scores(h), [-202, 60, 404, 404], flag)
  }
})

test('iki özel bitiş: katsayı 4; çiftten açmış, açmış ve açamamış rakipler', () => {
  const h = hand(e(BITTI, { cift: true, okey: true }), e(20, { cift: true }), e(12), e(ACAMADI))
  assert.equal(handKatsayi(h), 4)
  // biten −101×4; çiftten açmış 20×2×4; açmış 12×4; açamamış 202×4
  assert.deepEqual(scores(h), [-404, 160, 48, 808])
})

test('en yüksek katsayı 4: elden + okeyle; çifte + elden birlikte girilemez', () => {
  assert.equal(KATSAYI_MAX, 4)
  const h = hand(e(BITTI, { okey: true, elden: true }), e(ACAMADI), e(ACAMADI), e(ACAMADI))
  assert.equal(handKatsayi(h), 4)
  assert.deepEqual(scores(h), [-404, 808, 808, 808])

  const draft = {
    o1: { kalan: '-101', cezalar: [], rekor: false, cift: true, elden: true },
    o2: { kalan: '202', cezalar: [], rekor: false },
    o3: { kalan: '202', cezalar: [], rekor: false },
    o4: { kalan: '202', cezalar: [], rekor: false },
  }
  const v = validateHand(draft, players)
  assert.equal(v.errors.length, 1)
  assert.match(v.errors[0], /Ali: çifte bitiş ile elden bitiş birlikte olamaz/)
  assert.deepEqual(validateHand({ ...draft, o1: { ...draft.o1, cift: false } }, players).errors, [])
})

test('eski bir kayıtta çifte + elden varsa bozulmadan, yazıldığı gibi okunur', () => {
  const h = hand(e(BITTI, { cift: true, okey: true, elden: true }), e(ACAMADI), e(ACAMADI), e(ACAMADI))
  assert.equal(handKatsayi(h), 8)
  assert.deepEqual(scores(h), [-808, 1616, 1616, 1616])
  const s = { version: 2, id: 's1', createdAt: '2026-12-23T10:00:00.000Z', mode: 'single', players, teams: null, handsPerParti: 9, finished: false, partis: [{ id: 'p1', target: 9, ended: false, hands: [h] }] }
  assert.deepEqual(cleanSession(JSON.parse(JSON.stringify(s))), s)
})

test('çiftten açıp bitemeyen normal bitişte de elde kalanın iki katını yer', () => {
  const h = hand(e(BITTI), e(30, { cift: true }), e(30), e(0, { cift: true }))
  assert.deepEqual(scores(h), [-101, 60, 30, 0])
})

test('ceza ve rekor katlanmaz', () => {
  const h = hand(
    e(BITTI, { cift: true, okey: true, cezalar: [CEZA_ADIM] }),
    e(10, { cift: true, cezalar: [CEZA_ADIM, 70] }),
    e(25, { rekor: true }),
    e(ACAMADI, { rekor: true }),
  )
  assert.deepEqual(scores(h), [-404 + 101, 10 * 2 * 4 + 171, 25 * 4 - REKOR, 808 - REKOR])
  assert.equal(handParts(h, 'o2').kalanPuan, 80)
})

test('bitirensiz el (deste bitti): katsayı 1, kimse bitiş puanı almaz; çiftten açan yine iki katını yer', () => {
  const h = hand(e(35), e(18, { cift: true }), e(ACAMADI), e(7, { okey: true, elden: true }))
  assert.equal(handKatsayi(h), 1)
  assert.deepEqual(scores(h), [35, 36, 202, 7])
})

test('eşli oyunda bitenin eşine katsayı ne olursa olsun 0 yazılır; cezası ve rekoru işlenir', () => {
  const draft = {
    o1: { kalan: '-101', cezalar: [], rekor: false, cift: true },
    o2: { kalan: '15', cezalar: [], rekor: false },
    o3: { kalan: '44', cezalar: [CEZA_ADIM], rekor: true, cift: true },
    o4: { kalan: '202', cezalar: [], rekor: false },
  }
  const v = validateHand(draft, players, TEAMS)
  assert.deepEqual(v.errors, [])
  assert.equal(v.noFinisher, false)
  // Eşin elde kalanı 0 ve "çiftten açtı" işareti saklanmaz.
  assert.deepEqual(v.entries.o3, { kalan: 0, cezalar: [CEZA_ADIM], rekor: true })
  const h = { m: EL_MODELI, entries: v.entries }
  assert.deepEqual(scores(h), [-202, 30, 0, 404])
  assert.equal(handParts(h, 'o3', TEAMS).durum, 'es')
  assert.deepEqual(handLines(h, 'o3', TEAMS), [
    { kind: 'kalan', label: 'Eşi bitti', value: 0 },
    { kind: 'ceza', label: 'Ceza', value: 101 },
    { kind: 'rekor', label: 'Rekor', value: -101 },
  ])
})

test('el ayrıntısı her kalemi kendi satırında gösterir', () => {
  const h = hand(e(BITTI, { cift: true, okey: true }), e(30, { cift: true, cezalar: [CEZA_ADIM] }), e(12), e(ACAMADI))
  assert.deepEqual(handLines(h, 'o2'), [
    { kind: 'kalan', label: 'Elde kalan', value: 30 },
    { kind: 'carpan', label: 'Çiftten açtı', value: 2 },
    { kind: 'carpan', label: 'Çifte bitiş', value: 2 },
    { kind: 'carpan', label: 'Okeyle bitiş', value: 2 },
    { kind: 'ara', label: 'Eder', value: 240 },
    { kind: 'ceza', label: 'Ceza', value: 101 },
  ])
  assert.deepEqual(handLines(h, 'o1'), [
    { kind: 'bitti', label: 'Bitti', value: -101 },
    { kind: 'carpan', label: 'Çifte bitiş', value: 2 },
    { kind: 'carpan', label: 'Okeyle bitiş', value: 2 },
    { kind: 'ara-bitti', label: 'Eder', value: -404 },
  ])
  assert.deepEqual(handLines(h, 'o3').map((l) => l.kind), ['kalan', 'carpan', 'carpan', 'ara'])
  assert.equal(handFormula(h, 'o2'), '30 × 2 × 2 × 2 + 101 = 341')
  assert.equal(handFormula(h, 'o4'), '202 × 2 × 2 = 808')
  assert.equal(handFormula(hand(e(BITTI), e(5), e(5), e(5)), 'o2'), '= 5')
})

test('eski eller oldukları gibi okunur: −202 çifte bitti sayılır, rakipler katlanmaz', () => {
  const h = legacy(e(CIFTE_BITTI), e(60), e(ACAMADI), e(14, { cift: true, okey: true }))
  assert.equal(handKatsayi(h), 1)
  assert.deepEqual(scores(h), [-202, 60, 202, 14])
  assert.deepEqual(handLines(h, 'o1'), [{ kind: 'bitti', label: 'Çifte bitti', value: -202 }])
  const st = playerStats([{ hands: [h] }], players)
  assert.equal(st.o1.cifte, 1)
  assert.equal(st.o1.bitirme, 1)
  assert.equal(st.o1.bitti, 0)
})

test('doğrulama: elden bitişte başka kimse açmış olamaz', () => {
  const base = {
    o1: { kalan: '-101', cezalar: [], rekor: false, elden: true },
    o2: { kalan: '202', cezalar: [], rekor: false },
    o3: { kalan: '202', cezalar: [], rekor: false },
    o4: { kalan: '202', cezalar: [], rekor: false },
  }
  assert.deepEqual(validateHand(base, players).errors, [])
  const bad = validateHand({ ...base, o3: { kalan: '40', cezalar: [], rekor: false } }, players)
  assert.equal(bad.errors.length, 1)
  assert.match(bad.errors[0], /Elden bitişte başka kimse açmış olamaz: Can/)
  // Eşli oyunda bitenin eşi 0 alır; çelişki sayılmaz.
  assert.deepEqual(validateHand({ ...base, o3: { kalan: '', cezalar: [], rekor: false } }, players, TEAMS).errors, [])
})

test('doğrulama: işaretler yalnızca anlamlı oldukları yerde saklanır; biten yoksa uyarılır', () => {
  const v = validateHand(
    {
      o1: { kalan: '30', cezalar: [], rekor: false, cift: true, okey: true, elden: true },
      o2: { kalan: '202', cezalar: [], rekor: false, cift: true },
      o3: { kalan: '12', cezalar: [], rekor: false },
      o4: { kalan: '0', cezalar: [], rekor: false },
    },
    players,
  )
  assert.deepEqual(v.errors, [])
  assert.equal(v.noFinisher, true)
  assert.deepEqual(v.entries.o1, { kalan: 30, cezalar: [], rekor: false, cift: true })
  // Çiftten açıp elinde tam 202 kalan oyuncu açamamış sayılmaz: işaret durur, çift cezası da yazılır.
  assert.deepEqual(v.entries.o2, { kalan: 202, cezalar: [], rekor: false, cift: true, ciftCeza: true })
  // Yeni girişte −202 elle yazılamaz: çifte bitiş işaretle girilir.
  const old = validateHand({ ...Object.fromEntries(players.map((p) => [p.id, { kalan: '5', cezalar: [] }])), o1: { kalan: -202, cezalar: [] } }, players)
  assert.equal(old.errors.length, 1)
})

test('analiz: bitiş türleri ve çiftten açma ayrı sayılır', () => {
  const partis = [
    {
      hands: [
        hand(e(BITTI), e(10, { cift: true }), e(20), e(ACAMADI)),
        hand(e(BITTI, { cift: true, okey: true }), e(10), e(20, { cift: true }), e(ACAMADI)),
        hand(e(ACAMADI), e(BITTI, { elden: true }), e(ACAMADI), e(ACAMADI)),
        hand(e(5), e(6), e(7, { cift: true }), e(8)),
      ],
    },
  ]
  const st = playerStats(partis, players)
  assert.deepEqual(
    [st.o1.bitirme, st.o1.bitti, st.o1.cifte, st.o1.okeyle, st.o1.elden],
    [2, 1, 1, 1, 0],
  )
  assert.deepEqual([st.o2.bitirme, st.o2.bitti, st.o2.elden, st.o2.ciftAcma], [1, 0, 1, 1])
  assert.equal(st.o3.ciftAcma, 2)
  // Toplamlar: Ali −101 −404 +404 +5; Can 20 + 160 + 404 + 14
  assert.equal(st.o1.total, -96)
  assert.equal(st.o3.total, 598)
  // Ortalama elde kalan katlanmadan önceki puandır.
  assert.equal(st.o3.avgKalan, Math.round(((20 + 20 + 7) / 3) * 10) / 10)
  const side = sideStats(sides({ mode: 'team', players, teams: TEAMS }), st)
  assert.equal(side.t0.bitirme, 2)
  assert.equal(side.t1.bitirme, 1)
})

function sessionWith(mode = 'single') {
  return createSession({ mode, names: ['Ali', 'Veli', 'Can', 'Ece'], teamOf: [0, 1, 0, 1], handsPerParti: 9 })
}

test('oturum: yeni girilen ve düzeltilen eller güncel modelle kaydedilir, toplamlar katsayılıdır', () => {
  let s = sessionWith()
  const pid = s.partis[0].id
  s = addHand(s, pid, hand(e(BITTI, { okey: true }), e(30), e(ACAMADI), e(12, { cift: true })).entries)
  assert.equal(s.partis[0].hands[0].m, EL_MODELI)
  assert.deepEqual(partiPlayerTotals(s.partis[0], s.players), { o1: -202, o2: 60, o3: 404, o4: 48 })
  assert.equal(sessionResult(s).totals.o3, 404)

  // Eski biçimli bir el düzeltilince güncel modele geçer.
  const old = { ...s, partis: [{ ...s.partis[0], hands: [legacy(e(CIFTE_BITTI), e(60), e(30), e(10))] }] }
  assert.deepEqual(partiPlayerTotals(old.partis[0], old.players), { o1: -202, o2: 60, o3: 30, o4: 10 })
  const fixed = updateHand(old, pid, 'e1', hand(e(BITTI, { cift: true }), e(30), e(15), e(5)).entries)
  assert.equal(fixed.partis[0].hands[0].m, EL_MODELI)
  assert.deepEqual(partiPlayerTotals(fixed.partis[0], fixed.players), { o1: -202, o2: 60, o3: 30, o4: 10 })
})

test('sunucu biçimi: yeni alanlar taşınır, eski biçimli oturum olduğu gibi kalır', () => {
  let s = sessionWith('team')
  const pid = s.partis[0].id
  s = addHand(s, pid, hand(e(BITTI, { cift: true, elden: true }), e(ACAMADI), e(0), e(ACAMADI)).entries)
  const clean = cleanSession(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(clean, s)
  assert.deepEqual(clean.partis[0].hands[0].entries.o1, { kalan: -101, cezalar: [], rekor: false, cift: true, elden: true })

  // Eski istemcinin gönderdiği oturum: model yok, işaret yok, −202 var.
  const oldSession = { ...s, partis: [{ ...s.partis[0], hands: [legacy(e(CIFTE_BITTI), e(60), e(0), e(10))] }] }
  const oldClean = cleanSession(JSON.parse(JSON.stringify(oldSession)))
  assert.deepEqual(oldClean, oldSession)
  assert.ok(!('m' in oldClean.partis[0].hands[0]))
  assert.deepEqual(sessionResult(oldClean).playerTotals, { o1: -202, o2: 60, o3: 0, o4: 10 })

  // Bilinmeyen model ve işaret olmayan değerler.
  const badModel = JSON.parse(JSON.stringify(s))
  badModel.partis[0].hands[0].m = 3
  assert.equal(tryCleanSession(badModel), null)
  const sloppy = JSON.parse(JSON.stringify(s))
  sloppy.partis[0].hands[0].entries.o2.okey = 'evet'
  assert.ok(!('okey' in cleanSession(sloppy).partis[0].hands[0].entries.o2))
})

test('API: eski ve yeni biçimli eller birlikte gidip aynı toplamlarla geri gelir', async () => {
  let s = sessionWith()
  const pid = s.partis[0].id
  s = addHand(s, pid, hand(e(BITTI, { cift: true, okey: true }), e(20, { cift: true }), e(12), e(ACAMADI)).entries)
  s = { ...s, partis: [{ ...s.partis[0], hands: [legacy(e(CIFTE_BITTI), e(60), e(ACAMADI), e(14)), ...s.partis[0].hands] }] }
  const before = sessionResult(s).playerTotals
  assert.deepEqual(before, { o1: -202 - 404, o2: 60 + 160, o3: 202 + 48, o4: 14 + 808 })

  const env = { DB: fakeD1() }
  const id = newShareId()
  const url = `https://yazgec.test/api/oyun/${id}`
  const put = await handleApi(
    new Request(url, {
      method: 'PUT',
      headers: { authorization: `Bearer ${newShareKey()}` },
      body: JSON.stringify({ rev: 1, session: s }),
    }),
    env,
  )
  assert.equal(put.status, 201)
  const body = await (await handleApi(new Request(url), env)).json()
  assert.deepEqual(body.session, s)
  assert.deepEqual(sessionResult(tryCleanSession(body.session)).playerTotals, before)
})

test('kimse açamadan biten el sayılmaz: kaydedilemez', () => {
  const none = Object.fromEntries(players.map((p) => [p.id, { kalan: '202', cezalar: [], rekor: false }]))
  const v = validateHand(none, players)
  assert.equal(v.errors.length, 1)
  assert.match(v.errors[0], /Kimse açamadıysa el sayılmaz/)
  assert.equal(validateHand(none, players, TEAMS).errors.length, 1)
  // Bir kişi bile açtıysa (bitiren olmasa da) el yazılır.
  assert.deepEqual(validateHand({ ...none, o3: { kalan: '45', cezalar: [], rekor: false } }, players).errors, [])
  // Elden bitişte öbür üç oyuncu açamamıştır; bu geçerli bir eldir.
  assert.deepEqual(
    validateHand({ ...none, o1: { kalan: '-101', cezalar: [], rekor: false, elden: true } }, players).errors,
    [],
  )
})

const draftOf = (o2, extra = {}) => ({
  o1: { kalan: '-101', cezalar: [], rekor: false, ...extra },
  o2,
  o3: { kalan: '12', cezalar: [], rekor: false },
  o4: { kalan: '202', cezalar: [], rekor: false },
})

test('cezalı oyunda çiftten açıp 101 ve üstü kalana 101 ceza kendiliğinden yazılır', () => {
  assert.equal(CIFT_CEZA_ESIK, 101)
  const v = validateHand(draftOf({ kalan: '105', cezalar: [], rekor: false, cift: true }), players)
  assert.deepEqual(v.errors, [])
  assert.deepEqual(v.entries.o2, { kalan: 105, cezalar: [], rekor: false, cift: true, ciftCeza: true })
  const h = { m: EL_MODELI, entries: v.entries }
  // 105 × 2 + 101: ceza ham toplama bakar ve katlanmaz.
  assert.equal(handScore(h, 'o2'), 105 * 2 + CIFT_CEZA)
  assert.equal(handFormula(h, 'o2'), '105 × 2 + 101 = 311')
  assert.deepEqual(handLines(h, 'o2'), [
    { kind: 'kalan', label: 'Elde kalan', value: 105 },
    { kind: 'carpan', label: 'Çiftten açtı', value: 2 },
    { kind: 'ara', label: 'Eder', value: 210 },
    { kind: 'ceza', label: 'Çiftten 101 ve üstü', value: 101 },
  ])
})

test('eşik: 101 ceza getirir, 100 ve 60 getirmez; çiftten açmayana ve açamayana gelmez, çiftten açıp 202 kalana gelir', () => {
  const entryFor = (o2, options) => validateHand(draftOf(o2), players, null, options).entries.o2
  assert.equal(entryFor({ kalan: '101', cezalar: [], cift: true }).ciftCeza, true)
  assert.equal(entryFor({ kalan: '100', cezalar: [], cift: true }).ciftCeza, undefined)
  assert.equal(entryFor({ kalan: '60', cezalar: [], cift: true }).ciftCeza, undefined)
  assert.equal(entryFor({ kalan: '150', cezalar: [] }).ciftCeza, undefined)
  // Çiftten açıp elinde tam 202 kalan açmıştır: işaret durur, ceza gelir. İşaretsiz 202 açamadıdır.
  assert.deepEqual(entryFor({ kalan: '202', cezalar: [], cift: true }), { kalan: 202, cezalar: [], rekor: false, cift: true, ciftCeza: true })
  assert.deepEqual(entryFor({ kalan: '202', cezalar: [] }), { kalan: 202, cezalar: [], rekor: false })
  assert.equal(ciftCezaApplies({ kalan: 202, cift: true }), true)
  assert.equal(ciftCezaApplies({ kalan: 202, cift: false }), false)
  assert.equal(ciftCezaApplies({ kalan: 130, cift: true, zeroed: true }), false)
})

test('özel bitişte ceza katlanmaz; taşlar bitince kapanan elde de yazılır', () => {
  const special = validateHand(
    draftOf({ kalan: '105', cezalar: [CEZA_ADIM], rekor: false, cift: true }, { cift: true, okey: true }),
    players,
  )
  const h = { m: EL_MODELI, entries: special.entries }
  assert.equal(handKatsayi(h), 4)
  // 105 × 2 (çiftten açtı) × 4 (katsayı) + 101 (girilen ceza) + 101 (çiftten ceza)
  assert.equal(handScore(h, 'o2'), 105 * 2 * 4 + 101 + CIFT_CEZA)
  assert.equal(handFormula(h, 'o2'), '105 × 2 × 2 × 2 + 101 + 101 = 1042')

  const noFinisher = validateHand(
    { ...draftOf({ kalan: '120', cezalar: [], cift: true }), o1: { kalan: '30', cezalar: [] } },
    players,
  )
  assert.equal(noFinisher.noFinisher, true)
  assert.equal(handScore({ m: EL_MODELI, entries: noFinisher.entries }, 'o2'), 120 * 2 + CIFT_CEZA)
})

test('cezasız oyunda ve oyuncu kaldırdıysa ceza yazılmaz', () => {
  const o2 = { kalan: '105', cezalar: [], rekor: false, cift: true }
  assert.equal(validateHand(draftOf(o2), players, null, { cezali: false }).entries.o2.ciftCeza, undefined)
  const removed = validateHand(draftOf({ ...o2, ciftCezaYok: true }), players).entries.o2
  assert.deepEqual(removed, { kalan: 105, cezalar: [], rekor: false, cift: true })
  assert.equal(handScore({ m: EL_MODELI, entries: { o2: removed } }, 'o2'), 210)
})

test('eşli oyunda bitenin eşine çiftten cezası gelmez', () => {
  const v = validateHand(
    {
      o1: { kalan: '-101', cezalar: [] },
      o2: { kalan: '110', cezalar: [], cift: true },
      o3: { kalan: '140', cezalar: [], cift: true },
      o4: { kalan: '202', cezalar: [] },
    },
    players,
    TEAMS,
  )
  assert.deepEqual(v.entries.o3, { kalan: 0, cezalar: [], rekor: false })
  assert.equal(v.entries.o2.ciftCeza, true)
})

test('analiz çiftten cezasını öbür cezalarla birlikte sayar', () => {
  const partis = [{ hands: [hand(e(BITTI), e(105, { cift: true, ciftCeza: true, cezalar: [70] }), e(20), e(ACAMADI))] }]
  const st = playerStats(partis, players)
  assert.equal(st.o2.cezaCount, 2)
  assert.equal(st.o2.cezaTotal, 171)
  assert.equal(st.o2.total, 105 * 2 + 171)
})

test('oyun çeşidi: varsayılan cezalı; cezasız oyun alanla saklanır ve sunucu biçiminde taşınır', () => {
  const cezali = sessionWith()
  assert.equal(isCezali(cezali), true)
  assert.ok(!('cezasiz' in cezali))
  const cezasiz = createSession({ mode: 'single', names: ['Ali', 'Veli', 'Can', 'Ece'], teamOf: null, handsPerParti: 9, cezasiz: true })
  assert.equal(isCezali(cezasiz), false)
  assert.deepEqual(cleanSession(JSON.parse(JSON.stringify(cezasiz))), cezasiz)
  // Çeşit oyun sürerken değiştirilebilir; eller değişmez.
  const pid = cezali.partis[0].id
  const played = addHand(cezali, pid, hand(e(BITTI), e(105, { cift: true, ciftCeza: true }), e(1), e(2)).entries)
  const switched = setCezali(played, false)
  assert.equal(isCezali(switched), false)
  assert.deepEqual(switched.partis, played.partis)
  assert.deepEqual(setCezali(switched, true), played)
  // Alanın başka bir değeri cezasız saymaz.
  assert.ok(!('cezasiz' in cleanSession({ ...JSON.parse(JSON.stringify(cezali)), cezasiz: 'evet' })))
})

test('eski ellere geriye dönük ceza eklenmez: çiftten açıp 101 üstü kalmış eski kayıt aynı toplamla okunur', async () => {
  // Bu kuraldan önce girilmiş el: işaret yok, ceza yok.
  let s = sessionWith()
  const old = hand(e(BITTI), e(130, { cift: true }), e(10), e(ACAMADI))
  s = { ...s, partis: [{ ...s.partis[0], hands: [old] }] }
  assert.deepEqual(sessionResult(s).playerTotals, { o1: -101, o2: 260, o3: 10, o4: 202 })

  const env = { DB: fakeD1() }
  const id = newShareId()
  const url = `https://yazgec.test/api/oyun/${id}`
  const sent = setCezali(
    addHand(s, s.partis[0].id, hand(e(BITTI), e(105, { cift: true, ciftCeza: true }), e(1), e(2)).entries),
    false,
  )
  const put = await handleApi(
    new Request(url, { method: 'PUT', headers: { authorization: `Bearer ${newShareKey()}` }, body: JSON.stringify({ rev: 1, session: sent }) }),
    env,
  )
  assert.equal(put.status, 201)
  const back = (await (await handleApi(new Request(url), env)).json()).session
  assert.deepEqual(back, sent)
  assert.deepEqual(sessionResult(tryCleanSession(back)).playerTotals, { o1: -202, o2: 260 + 311, o3: 11, o4: 204 })
})

test('çiftten açıp elinde tam 202 kalan: 202 × 2 + 101 = 505; "Açamadı" 202 kalır', () => {
  const draft = (o2) => ({
    o1: { kalan: '-101', cezalar: [], rekor: false },
    o2,
    o3: { kalan: '201', cezalar: [], rekor: false, cift: true },
    o4: { kalan: '202', cezalar: [], rekor: false },
  })
  const score = (entries, id) => handScore({ m: 2, entries }, id)

  const cezali = validateHand(draft({ kalan: '202', cezalar: [], rekor: false, cift: true }), players)
  assert.deepEqual(cezali.errors, [])
  assert.equal(score(cezali.entries, 'o2'), 505)
  assert.equal(score(cezali.entries, 'o3'), 503)
  // Açamayan (işaretsiz 202) ve seriden açıp 202 kalan aynı yazılır: 202.
  assert.equal(score(cezali.entries, 'o4'), 202)
  assert.deepEqual(cezali.entries.o4, { kalan: 202, cezalar: [], rekor: false })

  // Cezasız oyunda çift cezası yok: 404.
  const cezasiz = validateHand(draft({ kalan: '202', cezalar: [], rekor: false, cift: true }), players, null, { cezali: false })
  assert.equal(score(cezasiz.entries, 'o2'), 404)

  // Özel bitişle katsayı da uygulanır: 202 × 2 × 2 + 101 = 909; açamayan 404.
  const okey = validateHand({ ...draft({ kalan: '202', cezalar: [], rekor: false, cift: true }), o1: { kalan: '-101', cezalar: [], rekor: false, okey: true } }, players)
  assert.equal(score(okey.entries, 'o2'), 909)
  assert.equal(score(okey.entries, 'o4'), 404)

  // Çiftten açan oyuncu açmıştır: rekor yazılabilir; açamayana yazılamaz.
  assert.deepEqual(validateHand(draft({ kalan: '202', cezalar: [], rekor: true, cift: true }), players).errors, [])
  assert.match(validateHand(draft({ kalan: '202', cezalar: [], rekor: true }), players).errors.join(' '), /açamayan oyuncuya rekor/)

  // Elden bitişte başka kimse açmış olamaz: çiftten açıp 202 kalan da açmış sayılır.
  const elden = validateHand({ ...draft({ kalan: '202', cezalar: [], rekor: false, cift: true }), o1: { kalan: '-101', cezalar: [], rekor: false, elden: true }, o3: { kalan: '202', cezalar: [], rekor: false } }, players)
  assert.match(elden.errors.join(' '), /Elden bitişte başka kimse açmış olamaz/)

  // Dökümde "Açamadı" değil, çarpanlı elde kalan görünür.
  assert.equal(handParts({ m: 2, entries: cezali.entries }, 'o2').durum, 'kalan')
  assert.equal(handParts({ m: 2, entries: cezali.entries }, 'o4').durum, 'acamadi')
})

test('kayıtlı oyunlar değişmez: işaretsiz 202 her biçimde açamadıdır', () => {
  // Bu kuraldan önce uygulama 202'de çift işaretini hiç saklamıyordu; eski eller işaretsizdir.
  const eski = { o1: { kalan: -101, cezalar: [], rekor: false, okey: true }, o2: { kalan: 202, cezalar: [], rekor: false }, o3: { kalan: 30, cezalar: [], rekor: false, cift: true }, o4: { kalan: 202, cezalar: [50], rekor: false } }
  assert.equal(handScore({ m: 2, entries: eski }, 'o2'), 404)
  assert.equal(handScore({ m: 2, entries: eski }, 'o4'), 454)
  // Modelsiz (en eski) elde katsayı da çift de uygulanmaz.
  assert.equal(handScore({ entries: eski }, 'o2'), 202)
  assert.equal(handScore({ entries: { ...eski, o2: { kalan: 404, cezalar: [], rekor: false } } }, 'o2'), 404)
})
