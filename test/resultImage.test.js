import test from 'node:test'
import assert from 'node:assert/strict'
import { IMAGE_WIDTH, resultFileName, resultLayout, resultModel } from '../src/lib/resultImage.js'
import { addHand, createSession, endPartiEarly, finishSession, startNextParti } from '../src/lib/session.js'
import { ACAMADI, BITTI } from '../src/lib/scoring.js'

const e = (kalan, extra = {}) => ({ kalan, cezalar: [], rekor: false, ...extra })

function game(mode) {
  let s = createSession({ mode, names: ['Ali', 'Veli', 'Can', 'Ece'], teamOf: [0, 1, 0, 1], handsPerParti: 2 })
  s = { ...s, createdAt: '2026-12-23T18:30:00.000Z' }
  const p1 = s.partis[0].id
  s = addHand(s, p1, { o1: e(BITTI), o2: e(40), o3: e(mode === 'team' ? 0 : 25), o4: e(ACAMADI) })
  s = addHand(s, p1, { o1: e(30), o2: e(BITTI, { okey: true }), o3: e(10), o4: e(mode === 'team' ? 0 : 20) })
  return s
}

test('parti resmi: eller satır, toplam altta, partiyi alan başlıkta', () => {
  const s = game('single')
  const m = resultModel(s, { partiIndex: 0, host: 'yazgec.test' })
  assert.equal(m.kicker, '1. partiyi alan')
  assert.equal(m.headline, 'Veli')
  assert.deepEqual(m.columns.map((c) => [c.name, c.lead, c.team]), [['Ali', false, null], ['Veli', true, null], ['Can', false, null], ['Ece', false, null]])
  assert.deepEqual(m.rows, [
    { label: '1', cells: [-101, 40, 25, 202] },
    { label: '2', cells: [60, -202, 20, 40] },
  ])
  assert.deepEqual(m.total, { label: 'Toplam', cells: [-41, -162, 45, 242] })
  assert.equal(m.meta, 'Tekli, cezalı · 2 el')
  assert.equal(m.date, '23 Aralık 2026')
  assert.deepEqual(m.sides, [])
  assert.deepEqual(m.footer, ['Sen de skor tut: yazgec.test', 'Düşük puan kazanır.'])
  // Adres bilinmiyorsa çağrı yazılmaz.
  assert.deepEqual(resultModel(s, { partiIndex: 0 }).footer, ['Düşük puan kazanır.'])
})

test('parti resmi: rekor yapılan el işaretlenir, öbür satırlarda alan yoktur', () => {
  let s = startNextParti(game('single'))
  const p2 = s.partis[1].id
  s = addHand(s, p2, { o1: e(BITTI), o2: e(50, { rekor: true }), o3: e(60), o4: e(70) })
  s = addHand(s, p2, { o1: e(10), o2: e(BITTI), o3: e(60), o4: e(70) })
  const rows = resultModel(s, { partiIndex: 1 }).rows
  assert.deepEqual(rows[0], { label: '1', cells: [-101, -51, 60, 70], rekor: [false, true, false, false] })
  assert.equal('rekor' in rows[1], false)
})

test('oturum resmi: partiler satır, genel toplam altta', () => {
  let s = startNextParti(game('single'))
  const p2 = s.partis[1].id
  s = addHand(s, p2, { o1: e(BITTI), o2: e(50), o3: e(60), o4: e(70) })
  s = finishSession(endPartiEarly(s, p2))
  const m = resultModel(s, { host: 'yazgec.test' })
  assert.equal(m.kicker, 'Şampiyon')
  assert.deepEqual(m.rows.map((r) => r.label), ['1. parti', '2. parti'])
  assert.deepEqual(m.rows[1].cells, [-101, 50, 60, 70])
  assert.deepEqual(m.total, { label: 'Genel', cells: [-142, -112, 105, 312] })
  assert.equal(m.meta, 'Tekli, cezalı · 2 parti, 3 el')
})

test('oturum resmi şampiyonu uygulamanın kuralıyla belirler', () => {
  let s = startNextParti(game('single'))
  const p2 = s.partis[1].id
  s = addHand(s, p2, { o1: e(BITTI), o2: e(50), o3: e(60), o4: e(70) })
  s = finishSession(endPartiEarly(s, p2))
  const m = resultModel(s)
  // Veli 1. partiyi, Ali 2. partiyi aldı; genel toplamı düşük olan Ali şampiyondur.
  assert.equal(m.headline, 'Ali')
  assert.deepEqual(m.sides.map((x) => [x.name, x.partiWins, x.lead]), [['Ali', 1, true], ['Veli', 1, false], ['Can', 0, false], ['Ece', 0, false]])
})

test('eşli oyun: çiftler adlarıyla, toplamlarıyla ve renk işaretiyle', () => {
  const s = game('team')
  const m = resultModel(s, { partiIndex: 0 })
  assert.deepEqual(m.columns.map((c) => c.team), [0, 1, 0, 1])
  assert.equal(m.meta, 'Eşli, cezalı · 2 el')
  // Ali & Can: −101 + 0 + 60 + 20 = −21; Veli & Ece: 40 + 202 − 202 + 0 = 40
  assert.deepEqual(m.sides.map((x) => [x.name, x.total, x.team, x.lead]), [['Ali & Can', -21, 0, true], ['Veli & Ece', 40, 1, false]])
  assert.equal(m.headline, 'Ali & Can')
  assert.deepEqual(m.columns.map((c) => c.lead), [true, false, true, false])
})

test('tek partili biten oturumda parti resmi şampiyonu gösterir; süren oyunda "Oyun sürüyor"', () => {
  const done = finishSession(game('single'))
  assert.equal(resultModel(done, { partiIndex: 0 }).kicker, 'Şampiyon')
  let live = createSession({ mode: 'single', names: ['Ali', 'Veli', 'Can', 'Ece'], teamOf: null, handsPerParti: 9 })
  live = addHand(live, live.partis[0].id, { o1: e(BITTI), o2: e(1), o3: e(2), o4: e(3) })
  assert.equal(resultModel(live, { partiIndex: 0 }).kicker, 'Oyun sürüyor')
})

test('resmin yüksekliği satır sayısıyla büyür; dosya adı tarihli', () => {
  const s = game('team')
  const a = resultLayout(resultModel(s, { partiIndex: 0 }))
  assert.equal(a.width, IMAGE_WIDTH)
  const many = { ...resultModel(s, { partiIndex: 0 }), rows: Array.from({ length: 20 }, () => ({ label: '1', cells: [1, 2, 3, 4] })) }
  const b = resultLayout(many)
  assert.ok(b.height > a.height)
  assert.ok(b.rowH < a.rowH)
  assert.equal(resultFileName(s, 0), 'yazgec-2026-12-23-parti-1.png')
  assert.equal(resultFileName(s), 'yazgec-2026-12-23.png')
})
