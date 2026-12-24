import test from 'node:test'
import assert from 'node:assert/strict'
import {
  entryScore,
  partiPlayerTotals,
  sessionPlayerTotals,
  sides,
  sideTotals,
  leaders,
  ranking,
  partiResult,
  sessionResult,
  rekorCounts,
  validateHand,
  validateSetup,
  isPartiDone,
  partnerOf,
  splitCeza,
  isValidCeza,
  entryLines,
  normalizeEntry,
} from '../src/lib/scoring.js'
import {
  createSession,
  addHand,
  updateHand,
  undoLastHand,
  endPartiEarly,
  extendParti,
  startNextParti,
  finishSession,
  activeParti,
  PAIRINGS,
  loadSession,
  saveSession,
  migrateSession,
  VERSION,
} from '../src/lib/session.js'
import { playerStats, sideStats } from '../src/lib/stats.js'

const e = (kalan, ceza = 0, rekor = false) => ({
  kalan,
  cezalar: Array.isArray(ceza) ? ceza : ceza ? [ceza] : [],
  rekor,
})

// values: her el için oyuncu sırasıyla [kalan] ya da [kalan, ceza, rekor]
function play(session, hands) {
  let s = session
  for (const row of hands) {
    const entries = {}
    s.players.forEach((p, i) => {
      const v = Array.isArray(row[i]) ? row[i] : [row[i]]
      entries[p.id] = e(...v)
    })
    s = addHand(s, activeParti(s).id, entries)
  }
  return s
}

const single4 = (opts = {}) =>
  createSession({
    mode: 'single',
    names: ['Ali', 'Veli', 'Can', 'Ece'],
    handsPerParti: 2,
    ...opts,
  })

const team = (names, opts = {}) =>
  createSession({
    mode: 'team',
    names,
    teamOf: PAIRINGS[0],
    handsPerParti: 2,
    ...opts,
  })

test('el puanı: kalan + ceza − rekor', () => {
  assert.equal(entryScore(e(45)), 45)
  assert.equal(entryScore(e(45, 101)), 146)
  assert.equal(entryScore(e(45, 0, true)), -56)
  assert.equal(entryScore(e(-101, 202, true)), 0)
  assert.equal(entryScore(undefined), 0)
})

test('parti ve oturum toplamları ellerden hesaplanır', () => {
  let s = single4()
  s = play(s, [
    [-101, 40, 202, [15, 101]],
    [30, -202, [60, 0, true], 12],
  ])
  assert.deepEqual(partiPlayerTotals(s.partis[0], s.players), {
    o1: -71,
    o2: -162,
    o3: 161,
    o4: 128,
  })
  s = startNextParti(s)
  s = play(s, [[10, 20, 30, 40]])
  assert.deepEqual(sessionPlayerTotals(s), { o1: -61, o2: -142, o3: 191, o4: 168 })
})

test('el düzeltilince toplamlar kendiliğinden değişir', () => {
  let s = play(single4(), [[10, 20, 30, 40]])
  const parti = s.partis[0]
  s = updateHand(s, parti.id, parti.hands[0].id, {
    o1: e(100),
    o2: e(20),
    o3: e(30),
    o4: e(40),
  })
  assert.equal(sessionPlayerTotals(s).o1, 100)
})

test('son el geri alınır, parti yeniden açılır', () => {
  let s = play(single4(), [
    [1, 2, 3, 4],
    [1, 2, 3, 4],
  ])
  assert.equal(isPartiDone(s.partis[0]), true)
  s = undoLastHand(s, s.partis[0].id)
  assert.equal(s.partis[0].hands.length, 1)
  assert.equal(isPartiDone(s.partis[0]), false)
})

test('eşli mod: 4 kişi 2 çift, varsayılan eşler karşılıklı oturanlar', () => {
  const s = team(['Ali', 'Veli', 'Can', 'Ece'])
  assert.deepEqual(s.teams, [
    ['o1', 'o3'],
    ['o2', 'o4'],
  ])
  // çift, harfle değil oyuncularının adıyla anılır
  assert.deepEqual(
    sides(s).map((x) => x.name),
    ['Ali & Can', 'Veli & Ece'],
  )
  assert.equal(sides(s).some((x) => 'label' in x), false)
  // üç eşleşmenin hepsi iki çift verir ve herkesi tam bir kez içerir
  for (const teamOf of PAIRINGS) {
    const t = createSession({ mode: 'team', names: ['A', 'B', 'C', 'D'], teamOf, handsPerParti: 1 }).teams
    assert.equal(t.length, 2)
    assert.deepEqual(t.flat().sort(), ['o1', 'o2', 'o3', 'o4'])
  }
})

test('eşler kurulumda seçildiği gibi olur', () => {
  const s = createSession({
    mode: 'team',
    names: ['A', 'B', 'C', 'D'],
    teamOf: [0, 0, 1, 1],
    handsPerParti: 1,
  })
  assert.deepEqual(s.teams, [
    ['o1', 'o2'],
    ['o3', 'o4'],
  ])
})

test('çift toplamı iki eşin toplamıdır', () => {
  let s = team(['A', 'B', 'C', 'D']) // eşler: o1-o3, o2-o4
  s = play(s, [
    [-101, 10, 0, 30],
    [5, 5, [5, 101], -101],
  ])
  const r = partiResult(s.partis[0], s)
  // A&C: −101 + 0 + 5 + 106 = 10 ; B&D: 10 + 30 + 5 − 101 = −56
  assert.deepEqual(r.totals, { t0: 10, t1: -56 })
  assert.equal(r.winner, 't1')
})

test('sıralama: düşük puan önde, eşitler aynı sırada', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const totals = { a: 50, b: -10, c: 50, d: 90 }
  assert.deepEqual(ranking(list, totals), [
    { id: 'b', total: -10, rank: 1 },
    { id: 'a', total: 50, rank: 2 },
    { id: 'c', total: 50, rank: 2 },
    { id: 'd', total: 90, rank: 4 },
  ])
  assert.deepEqual(leaders(list, { a: 1, b: 1, c: 2, d: 3 }), ['a', 'b'])
})

test('partide beraberlik: tek kazanan ilan edilmez', () => {
  let s = single4({ handsPerParti: 1 })
  s = play(s, [[10, 10, 30, 40]])
  const r = partiResult(s.partis[0], s)
  assert.equal(r.done, true)
  assert.equal(r.winner, null)
  assert.equal(r.tie, true)
  assert.deepEqual(r.winners, ['o1', 'o2'])
})

test('bitmemiş partinin kazananı olmaz', () => {
  const s = play(single4(), [[1, 2, 3, 4]])
  const r = partiResult(s.partis[0], s)
  assert.equal(r.done, false)
  assert.deepEqual(r.winners, [])
})

test('oturum: çok parti alan şampiyon', () => {
  let s = single4({ handsPerParti: 1 })
  s = play(s, [[0, 500, 600, 700]]) // Ali
  s = startNextParti(s)
  s = play(s, [[900, 0, 600, 700]]) // Veli
  s = startNextParti(s)
  s = play(s, [[900, 500, 600, 0]]) // Ece
  s = startNextParti(s) // 4. parti
  s = play(s, [[900, 0, 600, 700]]) // Veli
  assert.equal(sessionResult(s).done, false) // bitir denmeden oturum bitmez
  s = finishSession(s)
  const r = sessionResult(s)
  assert.equal(r.done, true)
  assert.deepEqual(r.partiWins, { o1: 1, o2: 2, o3: 0, o4: 1 })
  assert.equal(r.champion, 'o2')
  assert.equal(r.tie, false)
})

test('oturum: parti sayısı eşitse genel toplam belirler', () => {
  let s = single4({ handsPerParti: 1 })
  s = play(s, [[0, 50, 60, 70]])
  s = startNextParti(s)
  s = play(s, [[300, 0, 60, 70]])
  s = finishSession(s)
  const r = sessionResult(s)
  // Ali 1 parti, toplam 300; Veli 1 parti, toplam 50
  assert.equal(r.champion, 'o2')
  assert.deepEqual(
    r.standings.map((x) => [x.id, x.rank]),
    [
      ['o2', 1],
      ['o1', 2],
      ['o3', 3],
      ['o4', 4],
    ],
  )
})

test('oturum: parti de toplam da eşitse beraberlik, şampiyon yok', () => {
  let s = team(['A', 'B', 'C', 'D'], { handsPerParti: 1 })
  s = play(s, [[10, 30, 10, 30]]) // A&C 20, B&D 60
  s = startNextParti(s)
  s = play(s, [[30, 10, 30, 10]]) // A&C 60, B&D 20
  s = finishSession(s)
  const r = sessionResult(s)
  assert.equal(r.done, true)
  assert.equal(r.champion, null)
  assert.equal(r.tie, true)
  assert.deepEqual(r.champions, ['t0', 't1'])
})

test('oturum bitmeden şampiyon yok', () => {
  const s = play(single4(), [
    [1, 2, 3, 4],
    [1, 2, 3, 4],
  ])
  const r = sessionResult(s)
  assert.equal(r.done, false)
  assert.deepEqual(r.champions, [])
})

test('rekor: 101 düşer, cezaya karışmaz, sayılır', () => {
  let s = single4({ handsPerParti: 3 })
  s = play(s, [
    [[20, 0, true], 30, 40, 50],
    [[20, 101, true], 30, 40, [50, 0, true]],
    [10, 10, 10, 10],
  ])
  assert.deepEqual(rekorCounts(s.partis, s.players), { o1: 2, o2: 0, o3: 0, o4: 1 })
  const t = sessionPlayerTotals(s)
  assert.equal(t.o1, 20 - 101 + 20 + 101 - 101 + 10)
  assert.equal(t.o4, 50 + 50 - 101 + 10)
  assert.deepEqual(s.partis[0].hands[1].entries.o1.cezalar, [101])
})

test('parti erken bitirilir, el eklenir, sonraki parti açılır', () => {
  let s = single4({ handsPerParti: 9 })
  s = play(s, [[1, 2, 3, 4]])
  const id = s.partis[0].id
  assert.equal(startNextParti(s), s) // bitmeden sonraki açılmaz
  s = endPartiEarly(s, id)
  assert.equal(isPartiDone(s.partis[0]), true)
  s = extendParti(s, id)
  assert.equal(isPartiDone(s.partis[0]), false)
  assert.equal(s.partis[0].target, 2)
  s = endPartiEarly(s, id)
  s = startNextParti(s)
  assert.equal(s.partis.length, 2)
  assert.equal(activeParti(s).id, s.partis[1].id)
  // boş parti erken bitirilemez
  assert.equal(endPartiEarly(s, s.partis[1].id).partis[1].ended, false)
})

test('bitmiş partiye el eklenince hedef bir artar', () => {
  let s = single4({ handsPerParti: 2 })
  s = play(s, [
    [1, 2, 3, 4],
    [1, 2, 3, 4],
  ])
  s = finishSession(s)
  assert.equal(sessionResult(s).done, true)
  s = extendParti(s, s.partis[0].id)
  assert.equal(s.partis[0].target, 3)
  assert.equal(sessionResult(s).done, false)
})

const players = [
  { id: 'o1', name: 'Ali' },
  { id: 'o2', name: 'Veli' },
]

test('el doğrulama: en fazla bir bitiren', () => {
  const v = validateHand({ o1: { kalan: -101 }, o2: { kalan: -202 } }, players)
  assert.ok(v.errors.includes('Bir elde en fazla bir kişi bitebilir.'))
  assert.equal(validateHand({ o1: { kalan: -101 }, o2: { kalan: 40 } }, players).errors.length, 0)
})

test('el doğrulama: geçersiz ceza ve geçersiz eksi puan reddedilir', () => {
  for (const bad of [-101, 5, 270, 105, 0]) {
    assert.equal(validateHand({ o1: { kalan: 5, cezalar: [bad] }, o2: { kalan: 4 } }, players).errors.length, 1, String(bad))
  }
  assert.equal(validateHand({ o1: { kalan: 5, cezalar: [101, 10, 260, 101] }, o2: { kalan: 4 } }, players).errors.length, 0)
  assert.equal(validateHand({ o1: { kalan: -50 }, o2: { kalan: 4 } }, players).errors.length, 1)
  assert.equal(validateHand({ o1: { kalan: '1.5' }, o2: { kalan: 4 } }, players).errors.length, 1)
})

test('el doğrulama: boş puan uyarıdır, 0 sayılır', () => {
  const v = validateHand({ o1: { kalan: '', cezalar: [101, 70] }, o2: { kalan: '40', rekor: true } }, players)
  assert.deepEqual(v.errors, [])
  assert.deepEqual(v.emptyIds, ['o1'])
  assert.deepEqual(v.entries, {
    o1: { kalan: 0, cezalar: [101, 70], rekor: false },
    o2: { kalan: 40, cezalar: [], rekor: true },
  })
})

test('kurulum doğrulama: boş ve aynı isim', () => {
  const v = validateSetup({ mode: 'single', names: ['Ali', ' ali ', '', 'IŞIK', 'ışık'] })
  assert.equal(v.ok, false)
  assert.deepEqual(Object.keys(v.errors.names), ['1', '2', '4'])
  assert.equal(validateSetup({ mode: 'single', names: ['Ali', 'Veli'] }).ok, true)
})

test('kurulum doğrulama: her çiftte iki kişi', () => {
  const names = ['A', 'B', 'C', 'D']
  for (const teamOf of PAIRINGS) assert.equal(validateSetup({ mode: 'team', names, teamOf }).ok, true)
  assert.equal(validateSetup({ mode: 'team', names, teamOf: [0, 0, 0, 1] }).ok, false)
  assert.equal(validateSetup({ mode: 'team', names, teamOf: [0, 0, 0, 0] }).ok, false)
})

test('kalıcılık: kaydedilen oturum aynen yüklenir, bozuk veri yok sayılır', () => {
  const mem = new Map()
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  }
  const s = play(single4(), [[1, 2, 3, 4]])
  saveSession(storage, s)
  assert.deepEqual(loadSession(storage), s)
  mem.set('yazgec.session', '{bozuk')
  assert.equal(loadSession(storage), null)
  mem.set('yazgec.session', JSON.stringify({ version: 99 }))
  assert.equal(loadSession(storage), null)
  saveSession(storage, null)
  assert.equal(mem.has('yazgec.session'), false)
})

test('taraf toplamı yardımcıları', () => {
  const s = team(['A', 'B', 'C', 'D'])
  assert.deepEqual(sideTotals(sides(s), { o1: 1, o2: 2, o3: 3, o4: 4 }), { t0: 4, t1: 6 })
})

test('oturum açık uçlu: tek partiyle de bitirilebilir, sonra devam edilebilir', () => {
  let s = single4({ handsPerParti: 1 })
  assert.equal(finishSession(s), s) // parti bitmeden oturum bitmez
  s = play(s, [[5, 50, 60, 70]])
  s = finishSession(s)
  let r = sessionResult(s)
  assert.equal(r.done, true)
  assert.equal(r.champion, 'o1')
  s = startNextParti(s) // fikir değişti, bir parti daha
  assert.equal(sessionResult(s).done, false)
  s = play(s, [[900, 0, 60, 70]])
  s = finishSession(s)
  r = sessionResult(s)
  assert.equal(r.champion, 'o2') // 1-1, genel toplam: Ali 905, Veli 50
  s = undoLastHand(s, s.partis[1].id)
  assert.equal(s.finished, false)
})

test('eşli oyunda bitenin eşine elde kalan 0 yazılır, ceza ve rekor işlenir', () => {
  const s = team(['A', 'B', 'C', 'D']) // eşler: o1-o3, o2-o4
  assert.equal(partnerOf(s.teams, 'o1'), 'o3')
  assert.equal(partnerOf(s.teams, 'o4'), 'o2')
  assert.equal(partnerOf(null, 'o1'), null)
  const draft = {
    o1: { kalan: '-101' },
    o2: { kalan: '30' },
    o3: { kalan: '77', cezalar: [101], rekor: true }, // bitenin eşi
    o4: { kalan: '' },
  }
  const v = validateHand(draft, s.players, s.teams)
  assert.deepEqual(v.errors, [])
  assert.deepEqual(v.entries.o3, { kalan: 0, cezalar: [101], rekor: true })
  assert.equal(v.entries.o2.kalan, 30) // öbür çifte dokunulmaz
  assert.deepEqual(v.emptyIds, ['o4'])
  // eşin puanı boşsa uyarı çıkmaz
  const v2 = validateHand({ ...draft, o3: { kalan: '' }, o4: { kalan: '1' } }, s.players, s.teams)
  assert.deepEqual(v2.emptyIds, [])
  // tekli oyunda kural yok
  const v3 = validateHand(draft, s.players, null)
  assert.equal(v3.entries.o3.kalan, 77)
})

test('4 kişiden farklı ya da bozuk çiftli eski kayıt açılmaz, yeni oyuna düşer', () => {
  const mem = new Map()
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }
  const base = team(['A', 'B', 'C', 'D'])
  const six = {
    ...base,
    players: [...base.players, { id: 'o5', name: 'E' }, { id: 'o6', name: 'F' }],
    teams: [['o1', 'o4'], ['o2', 'o5'], ['o3', 'o6']],
  }
  for (const bad of [
    six,
    { ...single4(), players: single4().players.slice(0, 2) },
    { ...base, teams: null },
    { ...base, teams: [['o1', 'o2', 'o3'], ['o4']] },
  ]) {
    mem.set('yazgec.session', JSON.stringify(bad))
    assert.equal(loadSession(storage), null)
  }
  mem.set('yazgec.session', JSON.stringify(base))
  assert.deepEqual(loadSession(storage), base)
})

test('ceza listesi: birden fazla ceza toplanır', () => {
  assert.equal(entryScore(e(45, [101, 70, 101])), 317)
  assert.equal(entryScore(e(-101, [260], true)), 58)
  assert.equal(isValidCeza(101), true)
  assert.equal(isValidCeza(10), true)
  assert.equal(isValidCeza(260), true)
  assert.equal(isValidCeza(100), true)
  assert.equal(isValidCeza(270), false)
  assert.equal(isValidCeza(55), false)
})

test('eski tek sayılı ceza listeye bölünür, toplam değişmez', () => {
  assert.deepEqual(splitCeza(0), [])
  assert.deepEqual(splitCeza(101), [101])
  assert.deepEqual(splitCeza(202), [101, 101])
  assert.deepEqual(splitCeza(171), [101, 70])
  assert.deepEqual(splitCeza(70), [70])
  assert.deepEqual(splitCeza(300), [260, 40])
  assert.deepEqual(splitCeza(55), [55]) // bölünemeyen tutar korunur
  for (const n of [1, 33, 101, 111, 202, 303, 520, 777, 1000]) {
    assert.equal(splitCeza(n).reduce((a, b) => a + b, 0), n)
  }
  assert.deepEqual(normalizeEntry({ kalan: 5, ceza: 202, rekor: true }), {
    kalan: 5,
    cezalar: [101, 101],
    rekor: true,
  })
  assert.equal(entryScore({ kalan: 5, ceza: 202 }), 207) // eski biçim doğrudan da okunur
})

test('eski sürüm kayıt (tek sayılı ceza, sabit parti sayısı) bozulmadan açılır', () => {
  const v1 = {
    version: 1,
    id: 's1',
    createdAt: '2026-12-23T10:00:00.000Z',
    mode: 'single',
    players: [
      { id: 'o1', name: 'Ali' },
      { id: 'o2', name: 'Veli' },
      { id: 'o3', name: 'Can' },
      { id: 'o4', name: 'Ece' },
    ],
    teams: null,
    partiCount: 3,
    handsPerParti: 2,
    partis: [
      {
        id: 'p1',
        target: 2,
        ended: false,
        hands: [
          { id: 'e1', entries: { o1: { kalan: -101, ceza: 0, rekor: false }, o2: { kalan: 40, ceza: 202, rekor: true } } },
          { id: 'e2', entries: { o1: { kalan: 30, ceza: 171, rekor: false }, o2: { kalan: 12, ceza: 0, rekor: false } } },
        ],
      },
    ],
  }
  const mem = new Map([['yazgec.session', JSON.stringify(v1)]])
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }
  const s = loadSession(storage)
  assert.equal(s.version, VERSION)
  assert.equal('partiCount' in s, false)
  assert.equal(s.finished, false)
  assert.deepEqual(s.partis[0].hands[0].entries.o2, { kalan: 40, cezalar: [101, 101], rekor: true })
  assert.deepEqual(s.partis[0].hands[1].entries.o1, { kalan: 30, cezalar: [101, 70], rekor: false })
  // puanlar aynı: Ali −101 + 201 = 100, Veli 40 + 202 − 101 + 12 = 153
  assert.deepEqual(sessionPlayerTotals(s), { o1: 100, o2: 153, o3: 0, o4: 0 })
  assert.equal(migrateSession(s), s) // güncel kayıt değişmez
  assert.equal(sessionResult(s).partiResults[0].tie, true) // Can ve Ece'ye bu kayıtta puan yazılmamış
})

test('el dökümü: her kalem ayrı satır', () => {
  assert.deepEqual(entryLines(e(75, [101, 70], true)), [
    { kind: 'kalan', label: 'Elde kalan', value: 75 },
    { kind: 'ceza', label: 'Ceza', value: 101 },
    { kind: 'ceza', label: 'Ceza', value: 70 },
    { kind: 'rekor', label: 'Rekor', value: -101 },
  ])
  assert.deepEqual(entryLines(e(-101)), [{ kind: 'bitti', label: 'Bitti', value: -101 }])
  assert.deepEqual(entryLines(e(-202)), [{ kind: 'bitti', label: 'Çifte bitti', value: -202 }])
  assert.deepEqual(entryLines(e(202)), [{ kind: 'acamadi', label: 'Açamadı', value: 202 }])
  assert.deepEqual(entryLines(e(0, [50]), { partnerFinished: true }), [
    { kind: 'kalan', label: 'Eşi bitti', value: 0 },
    { kind: 'ceza', label: 'Ceza', value: 50 },
  ])
})

test('kişisel analiz: tekli oyun', () => {
  let s = single4({ handsPerParti: 4 })
  s = play(s, [
    [-101, 40, 202, [15, [101, 70]]],
    [30, -202, [60, 0, true], 12],
    [[25, [101, 101]], 18, 7, -101],
    [10, 202, 33, [8, 0, true]],
  ])
  const st = playerStats(s.partis, s.players, s.teams)
  // Ali: −101, 30, 227, 10
  assert.deepEqual(st.o1, {
    hands: 4, total: 166, bitti: 1, cifte: 0, acamadi: 0, bitirme: 1, okeyle: 0, elden: 0, ciftAcma: 0,
    openHands: 3, avgKalan: 21.7, cezaCount: 2, cezaTotal: 202, rekor: 0, best: -101, worst: 227,
  })
  // Veli: 40, −202, 18, 202
  assert.deepEqual(st.o2, {
    hands: 4, total: 58, bitti: 0, cifte: 1, acamadi: 1, bitirme: 1, okeyle: 0, elden: 0, ciftAcma: 0,
    openHands: 2, avgKalan: 29, cezaCount: 0, cezaTotal: 0, rekor: 0, best: -202, worst: 202,
  })
  // Can: 202, −41, 7, 33
  assert.deepEqual(st.o3, {
    hands: 4, total: 201, bitti: 0, cifte: 0, acamadi: 1, bitirme: 0, okeyle: 0, elden: 0, ciftAcma: 0,
    openHands: 3, avgKalan: 33.3, cezaCount: 0, cezaTotal: 0, rekor: 1, best: -41, worst: 202,
  })
  // Ece: 186, 12, −101, −93
  assert.deepEqual(st.o4, {
    hands: 4, total: 4, bitti: 1, cifte: 0, acamadi: 0, bitirme: 1, okeyle: 0, elden: 0, ciftAcma: 0,
    openHands: 3, avgKalan: 11.7, cezaCount: 2, cezaTotal: 171, rekor: 1, best: -101, worst: 186,
  })
  assert.deepEqual(playerStats([], s.players).o1.best, null)
  assert.equal(playerStats([], s.players).o1.avgKalan, null)
})

test('kişisel analiz: eşli oyunda eşi biten el ortalamaya girmez, çift toplamları', () => {
  let s = team(['A', 'B', 'C', 'D']) // eşler: o1-o3, o2-o4
  s = play(s, [
    [-101, 30, [0, 101, true], 40],
    [50, -202, 60, [0, [70]]],
  ])
  const st = playerStats(s.partis, s.players, s.teams)
  assert.equal(st.o3.openHands, 1) // ilk elde eşi bitti
  assert.equal(st.o3.avgKalan, 60)
  assert.equal(st.o4.openHands, 1)
  assert.equal(st.o4.avgKalan, 40)
  const side = sideStats(sides(s), st)
  // A&C: −101 + 0 + 50 + 60 = 9 ; B&D: 30 + 40 − 202 + 70 = −62
  assert.deepEqual(side.t0, { total: 9, bitirme: 1, acamadi: 0, cezaCount: 1, cezaTotal: 101, rekor: 1 })
  assert.deepEqual(side.t1, { total: -62, bitirme: 1, acamadi: 0, cezaCount: 1, cezaTotal: 70, rekor: 0 })
})
