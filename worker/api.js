// Paylaşım API'si. Veri D1'de durur (bağlama adı: DB).
//
//   GET /api/oyun/<kimlik>   Herkese açık, salt okunur. İstemci bildiği sürümü ?rev=N ile gönderir;
//                            değişmediyse gövdesiz 204 döner. Eski istemciler için If-None-Match
//                            (ETag = sürüm numarası) da geçerlidir: değişmediyse 304.
//                            Son güncellemesinden 30 gün geçen oyun 410 alır (bkz. worker/cleanup.js).
//   PUT /api/oyun/<kimlik>   Yalnızca oyunu başlatan cihaz. Authorization: Bearer <anahtar>.
//                            Gövde: { rev, session }. İlk PUT oyunu oluşturur ve anahtarın
//                            özetini (SHA-256) saklar; sonraki PUT'lar aynı anahtarı ister.
//
// Anahtar paylaşım linkinde yer almaz ve sunucuda düz metin saklanmaz.
// D1 bağlı değilse ya da hata verirse 503 döner; uygulama oyunu cihazda sürdürür.

import { cleanSession, ID_PATTERN, KEY_PATTERN, MAX_BODY_BYTES } from '../src/lib/wire.js'
import { API_CSP, BASE_SECURITY_HEADERS } from './security.js'
import { isExpired } from './cleanup.js'

export const LIMITS = {
  /**
   * Bir IP adresinin bir günde oluşturabileceği oyun sayısı. Her oyun başlarken sunucuya gittiği
   * için cömert tutulur: aynı ağdaki masalar ve tek IP'yi paylaşan mobil operatör aboneleri
   * birbirini engellemesin.
   */
  createsPerIpDay: 200,
  /** Bütün sitede bir günde oluşturulabilecek oyun sayısı. */
  createsPerDay: 3000,
  /** Tek bir oyuna bir günde yapılabilecek yazma sayısı. */
  writesPerGameDay: 600,
  maxRev: 1_000_000_000,
}

const BASE_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  ...BASE_SECURITY_HEADERS,
  'content-security-policy': API_CSP,
}

const json = (status, body, headers) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, ...headers },
  })

const error = (status, code, headers) => json(status, { error: code }, headers)

const dayOf = (now) => new Date(now).toISOString().slice(0, 10)

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Uzunluğu belli iki özetin sabit sürede karşılaştırması. */
function sameHash(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/**
 * Oluşturma sınırının sayıldığı adres. IPv4 olduğu gibi; IPv6'da ilk 64 bit (ağ kısmı), çünkü tek bir
 * hatta koca bir /64 verilir ve adresin kalanını istemci dilediği gibi değiştirebilir.
 */
export function rateKey(ip) {
  const text = String(ip).split('%')[0].toLowerCase()
  if (!text.includes(':')) return text
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(text)
  if (mapped) return mapped[1]
  const [head, tail] = text.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`
}

/** Gövdeyi en fazla `limit` bayt okur; aşarsa null döner. */
async function readBody(request, limit) {
  const declared = Number(request.headers.get('content-length') || 0)
  if (declared > limit) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const all = new Uint8Array(size)
  let offset = 0
  for (const c of chunks) {
    all.set(c, offset)
    offset += c.byteLength
  }
  return new TextDecoder().decode(all)
}

/** İzleme sayacı her açılışta değil, ortalama bu kadar açılışta bir yazılır. */
export const VIEW_SAMPLE = 10

/**
 * İzleme sayacı: gün başına tek sayı, kişiye dair hiçbir şey yazılmaz. Anahtarsız bir okuma
 * veritabanına her seferinde yazmasın diye örneklenir: ortalama VIEW_SAMPLE açılışta bir yazılır ve
 * sayaç o kadar artar. Sayı bu yüzden bir tahmindir (çok açılışta gerçeğe yaklaşır).
 * Tablo henüz yoksa ya da yazma limiti dolduysa sessizce geçilir; skorun okunmasını hiçbir zaman engellemez.
 */
function countView(db, now, ctx, random) {
  if (random() >= 1 / VIEW_SAMPLE) return null
  const work = db
    .prepare(
      "INSERT INTO daily_stats (day, key, n) VALUES (?, 'izleme', ?) ON CONFLICT (day, key) DO UPDATE SET n = n + excluded.n",
    )
    .bind(dayOf(now), VIEW_SAMPLE)
    .run()
    .catch(() => {})
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work)
  return work
}

/** If-None-Match değerleri arasında bu etiket var mı. Zayıf (W/"N") ve güçlü ("N") biçim eşit sayılır. */
export function etagMatches(header, etag) {
  if (!header) return false
  const strip = (v) => v.trim().replace(/^W\//, '')
  return header.split(',').some((v) => v.trim() === '*' || strip(v) === etag)
}

async function getGame(db, id, request, now, ctx, random) {
  const row = await db
    .prepare('SELECT rev, data, updated_at FROM games WHERE id = ?')
    .bind(id)
    .first()
  if (!row) return error(404, 'yok')
  // Saklama süresi dolmuş oyun: veri silinmiştir (ya da ilk temizlikte silinecektir), link kapalıdır.
  if (isExpired(row, now)) return error(410, 'suresi_doldu')

  const etag = `"${row.rev}"`
  // Yanıt tarayıcıda saklanmaz: izleyen ekran her yoklamada sunucunun güncel cevabını görür.
  const headers = { etag, 'cache-control': 'no-store' }
  const known = new URL(request.url).searchParams.get('rev')
  if (known !== null && known === String(row.rev)) {
    return new Response(null, { status: 204, headers: { ...BASE_HEADERS, ...headers } })
  }
  const conditional = request.headers.get('if-none-match')
  if (etagMatches(conditional, etag)) {
    return new Response(null, { status: 304, headers: { ...BASE_SECURITY_HEADERS, ...headers } })
  }
  // İzleyen ekran sayfa açılınca sürüm bildirmeden sorar; sonraki yoklamalar bildirir.
  // Bu yüzden sürümsüz her GET bir "link açıldı" sayılır.
  if (request.method === 'GET' && known === null && conditional === null) {
    const counted = countView(db, now, ctx, random)
    if (!ctx) await counted
  }
  // data zaten doğrulanmış JSON; yeniden ayrıştırmadan yerleştirilir.
  const body = `{"id":"${id}","rev":${row.rev},"updatedAt":${row.updated_at},"session":${row.data}}`
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 200,
    headers: { ...BASE_HEADERS, ...headers },
  })
}

async function putGame(db, id, request, now) {
  const auth = request.headers.get('authorization') || ''
  const key = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!KEY_PATTERN.test(key)) return error(401, 'anahtar_yok')

  const text = await readBody(request, MAX_BODY_BYTES)
  if (text === null) return error(413, 'cok_buyuk')

  let rev
  let data
  let finished
  try {
    const body = JSON.parse(text)
    rev = body.rev
    if (!Number.isInteger(rev) || rev < 1 || rev > LIMITS.maxRev) throw new Error('rev')
    const session = cleanSession(body.session, { strict: true })
    finished = session.finished ? 1 : 0
    data = JSON.stringify(session)
  } catch {
    return error(400, 'gecersiz')
  }

  const keyHash = await sha256Hex(key)
  const day = dayOf(now)
  const existing = await db
    .prepare('SELECT key_hash, rev, write_day, write_count FROM games WHERE id = ?')
    .bind(id)
    .first()

  if (existing) {
    if (!sameHash(existing.key_hash, keyHash)) return error(403, 'yetkisiz')
    // Eski ya da yinelenen gönderim: yazmadan başarılı say.
    if (rev <= existing.rev) return json(200, { rev: existing.rev })

    const writesToday = existing.write_day === day ? existing.write_count : 0
    if (writesToday >= LIMITS.writesPerGameDay) return error(429, 'limit', { 'retry-after': '3600' })

    await db
      .prepare(
        'UPDATE games SET rev = ?, data = ?, finished = ?, updated_at = ?, write_day = ?, write_count = ? WHERE id = ? AND rev < ?',
      )
      .bind(rev, data, finished, now, day, writesToday + 1, id, rev)
      .run()
    return json(200, { rev })
  }

  // Yeni oyun: günlük oluşturma sınırlarına bakılır (sınır aşılmışsa hiçbir şey yazılmaz).
  const ip = request.headers.get('cf-connecting-ip') || 'yok'
  const ipBucket = `ip:${(await sha256Hex(`${day}|${rateKey(ip)}`)).slice(0, 24)}`
  const counts = await db
    .prepare('SELECT bucket, n FROM counters WHERE day = ? AND bucket IN (?, ?)')
    .bind(day, 'all', ipBucket)
    .all()
  const countOf = (bucket) => counts.results.find((r) => r.bucket === bucket)?.n || 0
  if (countOf('all') >= LIMITS.createsPerDay || countOf(ipBucket) >= LIMITS.createsPerIpDay) {
    return error(429, 'limit', { 'retry-after': '3600' })
  }

  const bump = db.prepare(
    'INSERT INTO counters (day, bucket, n) VALUES (?, ?, 1) ON CONFLICT (day, bucket) DO UPDATE SET n = n + 1',
  )
  const statements = [
    db
      .prepare(
        'INSERT INTO games (id, key_hash, rev, data, finished, created_at, updated_at, write_day, write_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT (id) DO NOTHING',
      )
      .bind(id, keyHash, rev, data, finished, now, now, day),
    bump.bind(day, 'all'),
    bump.bind(day, ipBucket),
  ]
  // Günün ilk oyununda önceki günlerin sayaçları silinir.
  if (countOf('all') === 0) statements.push(db.prepare('DELETE FROM counters WHERE day < ?').bind(day))

  const [inserted] = await db.batch(statements)
  // Aynı kimlik aynı anda başka bir istekle oluşturulduysa: istemci yeniden dener.
  if (!inserted.meta.changes) return error(409, 'cakisma', { 'retry-after': '2' })
  return json(201, { rev })
}

/** /api/ altındaki istekleri karşılar. `now` testler için dışarıdan verilebilir. */
export async function handleApi(request, env, { now = Date.now(), ctx = null, random = Math.random } = {}) {
  const url = new URL(request.url)
  const match = /^\/api\/oyun\/([^/]+)$/.exec(url.pathname)
  if (!match) return error(404, 'yok')
  if (!ID_PATTERN.test(match[1])) return error(404, 'yok')
  const id = match[1]

  const method = request.method
  if (method !== 'GET' && method !== 'HEAD' && method !== 'PUT') {
    return error(405, 'yontem', { allow: 'GET, HEAD, PUT' })
  }

  // D1 henüz bağlanmadıysa paylaşım kapalıdır; skor tutma bundan etkilenmez.
  if (!env.DB) return error(503, 'kapali', { 'retry-after': '600' })

  try {
    return method === 'PUT' ? await putGame(env.DB, id, request, now) : await getGame(env.DB, id, request, now, ctx, random)
  } catch (e) {
    // Tablo yok, günlük D1 limiti doldu ya da D1'e ulaşılamadı.
    console.error('api', e && e.message)
    return error(503, 'gecici', { 'retry-after': '60' })
  }
}
