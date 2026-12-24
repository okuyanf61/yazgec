import test from 'node:test'
import assert from 'node:assert/strict'
import { addHand, createSession, finishSession, startNextParti } from '../src/lib/session.js'
import { handScore, isSessionDone, sameDraft, sessionLeaders, sessionRanks, sessionResult, validateHand } from '../src/lib/scoring.js'
import { QUESTIONS } from '../src/lib/questions.js'
import { tryCleanSession } from '../src/lib/wire.js'

const e = (kalan) => ({ kalan, cezalar: [], rekor: false })
const game = (handsPerParti = 1) =>
  createSession({ mode: 'single', names: ['Ali', 'Veli', 'Can', 'Ece'], teamOf: [0, 1, 0, 1], handsPerParti })
const play = (s, o1, o2, o3 = 50, o4 = 60) => addHand(s, s.partis[s.partis.length - 1].id, { o1: e(o1), o2: e(o2), o3: e(o3), o4: e(o4) })

test('"Sonraki parti"ye basıp el girmeden oturum bitirilebilir: boş son parti sayılmaz', () => {
  let s = play(game(), -101, 10)
  s = startNextParti(s)
  assert.equal(s.partis.length, 2)
  const done = finishSession(s)
  assert.equal(done.finished, true)
  assert.equal(done.partis.length, 1)
  assert.equal(isSessionDone(done), true)
  assert.equal(sessionResult(done).champion, 'o1')
  assert.ok(tryCleanSession(done))

  // Yarım kalmış (eli girilmiş ama bitmemiş) parti varken bitirilemez.
  const half = play(startNextParti(play(play(game(2), -101, 10), -101, 10)), -101, 10)
  assert.equal(half.partis.length, 2)
  assert.equal(finishSession(half).finished, false)
  // Hiç el girilmemiş oyun bitirilemez; tek boş parti silinmez.
  assert.equal(finishSession(game()).finished, false)
  assert.equal(finishSession(game()).partis.length, 1)
})

test('"önde" şampiyon kuralıyla aynı ölçüte bakar: önce alınan parti, eşitse genel toplam', () => {
  // Ali iki parti alır ama bir partide çok yüksek yazar; Veli tek parti alır, genel toplamı en düşük.
  let s = play(game(), -101, 10)
  s = play(startNextParti(s), -101, 10)
  s = play(startNextParti(s), 900, -101)
  const r = sessionResult(s)
  assert.ok(r.totals.o2 < r.totals.o1)
  assert.deepEqual(sessionLeaders(s), ['o1'])
  assert.equal(sessionRanks(s).o1, 1)
  assert.equal(sessionRanks(s).o2, 2)
  // Oturum bitince şampiyon da aynı kişidir.
  assert.equal(sessionResult(finishSession(s)).champion, 'o1')

  // Parti sayısı eşitse genel toplamı düşük olan öndedir; o da eşitse başa baş.
  let t = play(game(), -101, 10)
  t = play(startNextParti(t), 30, -101)
  assert.deepEqual(sessionLeaders(t), ['o2'])
  let u = play(game(), -101, 10)
  u = play(startNextParti(u), 10, -101)
  assert.deepEqual(sessionLeaders(u), ['o1', 'o2'])
})

const PLAYERS = [{ id: 'o1', name: 'Ali' }, { id: 'o2', name: 'Veli' }, { id: 'o3', name: 'Can' }, { id: 'o4', name: 'Ece' }]
const d = (kalan, extra = {}) => ({ kalan: String(kalan), cezalar: [], rekor: false, cift: false, okey: false, elden: false, ciftCezaYok: false, ...extra })

test('cezalı girilen elin çift cezası, oyun cezasıza çevrildikten sonra düzeltilince de durur', () => {
  const draft = { o1: d(-101), o2: d(120, { cift: true }), o3: d(10), o4: d(20) }
  const first = validateHand(draft, PLAYERS, null, { cezali: true }).entries
  assert.equal(first.o2.ciftCeza, true)
  assert.equal(handScore({ m: 2, entries: first }, 'o2'), 341)

  // Oyun cezasıza çevrildi; el düzeltiliyor (ör. başka oyuncunun puanı değişti).
  const edit = { ...draft, o2: { ...draft.o2, ciftCezaKayitli: true }, o3: d(15) }
  const again = validateHand(edit, PLAYERS, null, { cezali: false }).entries
  assert.equal(again.o2.ciftCeza, true)
  assert.equal(handScore({ m: 2, entries: again }, 'o2'), 341)
  // Oyuncu cezayı elle kaldırırsa kalkar; cezasız oyunda yeni girilen ele hiç yazılmaz.
  const removed = { ...edit, o2: { ...edit.o2, ciftCezaYok: true } }
  assert.equal(validateHand(removed, PLAYERS, null, { cezali: false }).entries.o2.ciftCeza, undefined)
  assert.equal(validateHand(draft, PLAYERS, null, { cezali: false }).entries.o2.ciftCeza, undefined)
})

test('düzeltme ekranında hiçbir şeye dokunulmadıysa taslak "aynı" sayılır', () => {
  const a = { o1: d(-101, { cift: true }), o2: d(60) }
  assert.equal(sameDraft(a, JSON.parse(JSON.stringify(a))), true)
  assert.equal(sameDraft(a, { ...a, o2: d(61) }), false)
})

test('açamayan oyuncuya rekor yazılmaz', () => {
  const draft = { o1: d(-101), o2: d(202, { rekor: true }), o3: d(10), o4: d(20) }
  assert.match(validateHand(draft, PLAYERS).errors.join(' '), /Veli: açamayan oyuncuya rekor yazılmaz/)
  assert.deepEqual(validateHand({ ...draft, o2: d(201, { rekor: true }) }, PLAYERS).errors, [])
})

test('"elden biten kaç yazar" sayfasındaki tablo yalnızca oluşabilecek satırları taşır', () => {
  const q = QUESTIONS.find((x) => x.slug === 'elden-bitme-kac-puan')
  const rows = q.blocks.find((b) => b.table).table.rows.map((r) => r.join(' | '))
  assert.deepEqual(rows, ['Elden biten | −202', 'Açamayan (öbür oyuncular) | 404', 'Eşli oyunda bitenin eşi | 0'])
})

// ---- Kayıt yükleme ve iki sekme ----

const { loadSession, saveSession, closeOpenGame, isSoundSession, BROKEN_KEY, SESSION_KEY, PREFS_KEY } = await import('../src/lib/session.js')
const { HISTORY_KEY, loadHistory } = await import('../src/lib/history.js')
const { createSyncer } = await import('../src/lib/sync.js')
const { SHARES_KEY, newShareId, newShareKey } = await import('../src/lib/share.js')
const { memoryStorage, sampleSession } = await import('./helpers.js')

test('bozuk oyun kaydı yüklenmez ve atılmaz: uygulama kurulumla açılır, kayıt ayrı yerde durur', () => {
  const good = sampleSession({ mode: 'team' })
  const broken = {
    'oyuncular null': { ...good, players: [null, null, null, null] },
    'isim nesne': { ...good, players: good.players.map((p, i) => (i ? p : { ...p, name: { a: 1 } })) },
    'isim sayı': { ...good, players: good.players.map((p, i) => (i ? p : { ...p, name: 5 })) },
    'el null': { ...good, partis: [{ ...good.partis[0], hands: [null] }] },
    'el kayıtsız': { ...good, partis: [{ ...good.partis[0], hands: [{ id: 'e1' }] }] },
    'kalan metin': { ...good, partis: [{ ...good.partis[0], hands: [{ id: 'e1', entries: { o1: { kalan: '30', cezalar: [] }, o2: { kalan: 1, cezalar: [] }, o3: { kalan: 1, cezalar: [] }, o4: { kalan: 1, cezalar: [] } } }] }] },
    'hedef sayı değil': { ...good, partis: [{ ...good.partis[0], target: null }] },
    'tarih yok': { ...good, createdAt: undefined },
    'tarih bozuk': { ...good, createdAt: 'dün' },
    'çiftler metin': { ...good, teams: ['ab', 'cd'] },
    'çiftlerde bilinmeyen oyuncu': { ...good, teams: [['x', 'y'], ['z', 'w']] },
    'çiftte yinelenen oyuncu': { ...good, teams: [['o1', 'o1'], ['o2', 'o3']] },
    'tekli oyunda çiftler': { ...good, mode: 'single', teams: 5 },
    'el sayısı yok': { ...good, handsPerParti: undefined },
  }
  for (const [what, value] of Object.entries(broken)) {
    const raw = JSON.stringify(value)
    const storage = memoryStorage({ [SESSION_KEY]: raw })
    assert.equal(loadSession(storage), null, what)
    assert.equal(storage.getItem(BROKEN_KEY), raw, what)
  }
  const junk = memoryStorage({ [SESSION_KEY]: '{bozuk' })
  assert.equal(loadSession(junk), null)
  assert.equal(junk.getItem(BROKEN_KEY), '{bozuk')

  // Sağlam kayıt, sunucunun sayı sınırlarını aşsa da yüklenir (cihazdaki oyun reddedilmez).
  const storage = memoryStorage()
  saveSession(storage, good)
  assert.deepEqual(loadSession(storage), good)
  const long = { ...good, partis: [{ ...good.partis[0], target: 99 }] }
  assert.equal(isSoundSession(long), true)
  assert.equal(storage.getItem(BROKEN_KEY), null)
})

test('"açık oyunu kapat": oyun kaydı yoldan çekilir, Geçmiş ve paylaşım kayıtları durur', () => {
  const s = sampleSession()
  const history = JSON.stringify([{ session: s, updatedAt: 1 }])
  const shares = JSON.stringify({ [s.id]: { id: newShareId(), key: newShareKey(), rev: 2, sent: 2 } })
  const storage = memoryStorage({ [SESSION_KEY]: '{"version":2,"bozuk":true}', [PREFS_KEY]: '{"names":[5]}', [HISTORY_KEY]: history, [SHARES_KEY]: shares, 'yazgec.theme': 'dark' })
  closeOpenGame(storage)
  assert.equal(storage.getItem(SESSION_KEY), null)
  assert.equal(storage.getItem(PREFS_KEY), null)
  assert.equal(storage.getItem(BROKEN_KEY), '{"version":2,"bozuk":true}')
  assert.equal(storage.getItem(HISTORY_KEY), history)
  assert.equal(loadHistory(storage).length, 1)
  assert.equal(storage.getItem(SHARES_KEY), shares)
  assert.equal(storage.getItem('yazgec.theme'), 'dark')
})

test('iki sekme: öbür sekmenin paylaşım kayıtları alınır, sürüm geriye gitmez', () => {
  const id = newShareId()
  const key = newShareKey()
  const storage = memoryStorage({ [SHARES_KEY]: JSON.stringify({ s1: { id, key, rev: 3, sent: 3 } }) })
  const syncer = createSyncer({ storage, fetchFn: async () => new Response('{}'), getSession: () => null, setTimer: () => 0, clearTimer: () => {} })
  // Öbür sekme aynı oyunu 8. sürüme taşıdı ve yeni bir oyun paylaştı.
  const other = { id: newShareId(), key: newShareKey(), rev: 1, sent: 1 }
  storage.setItem(SHARES_KEY, JSON.stringify({ s1: { id, key, rev: 8, sent: 8 }, s2: other }))
  syncer.adopt()
  assert.deepEqual(syncer.shareOf('s1'), { id, key, rev: 8, sent: 8 })
  assert.deepEqual(syncer.shareOf('s2'), other)
  assert.equal(syncer.statusOf('s1'), 'synced')
  // Depolamadaki kayıt bu sekmeninkinden eskiyse (olay gecikti) büyük olan kalır.
  storage.setItem(SHARES_KEY, JSON.stringify({ s1: { id, key, rev: 5, sent: 5 }, s2: other }))
  syncer.adopt()
  assert.equal(syncer.shareOf('s1').rev, 8)
  // Öbür sekmede silinen oyun burada da silinir.
  storage.setItem(SHARES_KEY, JSON.stringify({ s1: { id, key, rev: 8, sent: 8 } }))
  syncer.adopt()
  assert.equal(syncer.shareOf('s2'), null)
})
