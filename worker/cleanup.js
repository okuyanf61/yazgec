// Saklama süresi ve günlük temizlik. Cloudflare'de günde bir kez zamanlanmış olarak (bkz. wrangler.jsonc,
// "triggers"), kendi sunucusunda bir zamanlayıcıyla (server/index.js) çalışır.
//
// - Son güncellemesinden RETENTION_DAYS gün geçen oyunun verisi (adlar, skorlar) sunucudan silinir.
//   Cihazdaki kayıt ve Geçmiş bundan etkilenmez.
// - Satırın kendisi (kimlik ve anahtar özeti) TOMBSTONE_DAYS gün daha durur. Böylece link "kapandı"
//   diye cevap verir ve kimliği yalnızca asıl sahibi yeniden yazabilir: linki bilen biri, verisi
//   silinmiş oyunun kimliğini kendi anahtarıyla sahiplenemez. Oyunun sahibi yeniden paylaşırsa
//   (ya da oyuna devam ederse) aynı link aynı anahtarla yeniden açılır.
// - Günlük sayaçlar da süresiz büyümez: hız sınırı sayaçları bir gün, ölçüm sayaçları STATS_DAYS gün durur.

export const RETENTION_DAYS = 30
export const TOMBSTONE_DAYS = 365
export const STATS_DAYS = 400

const DAY_MS = 24 * 3600 * 1000
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)

/** Verisi silinmiş (süresi dolmuş) oyunun `data` alanı. */
export const EXPIRED_DATA = ''

/** Oyunun saklama süresi doldu mu (temizlik henüz çalışmamış olsa da). */
export const isExpired = (row, now) => row.data === EXPIRED_DATA || now - row.updated_at > RETENTION_DAYS * DAY_MS

/** Temizliği bir kez çalıştırır. Dönen: { expired, removed } (verisi silinen ve tümüyle silinen oyun sayısı). */
export async function cleanup(db, now = Date.now()) {
  const [expired, removed] = await db.batch([
    db.prepare('UPDATE games SET data = ? WHERE updated_at < ? AND data <> ?').bind(EXPIRED_DATA, now - RETENTION_DAYS * DAY_MS, EXPIRED_DATA),
    db.prepare('DELETE FROM games WHERE updated_at < ?').bind(now - (RETENTION_DAYS + TOMBSTONE_DAYS) * DAY_MS),
    db.prepare('DELETE FROM counters WHERE day < ?').bind(dayOf(now)),
  ])
  // Ölçüm tablosu henüz kurulmamış olabilir; temizliğin geri kalanını engellemez.
  await db
    .prepare('DELETE FROM daily_stats WHERE day < ?')
    .bind(dayOf(now - STATS_DAYS * DAY_MS))
    .run()
    .catch(() => {})
  return { expired: expired.meta.changes, removed: removed.meta.changes }
}
