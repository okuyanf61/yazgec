// Cloudflare D1'in bu uygulamanın kullandığı kısmı, Node'un kendi SQLite modülü üstünde.
// Kendi sunucunda çalışırken worker/api.js'e D1 yerine bu verilir; testler de aynı adaptörü kullanır.
// Böylece API kodu Cloudflare'de ve kendi sunucuda aynıdır.

import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'

/**
 * Göç dosyalarını (ada göre sırayla) bir kez uygular. Uygulananlar `schema_migrations` tablosunda
 * tutulur; aynı dosya ikinci kez çalıştırılmaz. Dönen: bu çağrıda uygulanan dosya adları.
 */
export function applyMigrations(sqlite, dir, { skip = [] } = {}) {
  sqlite.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)')
  const done = new Set(sqlite.prepare('SELECT name FROM schema_migrations').all().map((r) => r.name))
  const applied = []
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(file) || skip.includes(file)) continue
    sqlite.exec('BEGIN')
    try {
      sqlite.exec(readFileSync(new URL(file, dir), 'utf8'))
      sqlite.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(file, Date.now())
      sqlite.exec('COMMIT')
    } catch (e) {
      sqlite.exec('ROLLBACK')
      throw e
    }
    applied.push(file)
  }
  return applied
}

/** SQLite bağlantısını D1 arayüzüyle sarar: prepare().bind().first()/all()/run() ve batch(). */
export function d1From(sqlite) {
  const statement = (sql, args = []) => ({
    bind: (...next) => statement(sql, next),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => {
      const info = sqlite.prepare(sql).run(...args)
      return { meta: { changes: Number(info.changes) } }
    },
    _run: () => {
      const info = sqlite.prepare(sql).run(...args)
      return { meta: { changes: Number(info.changes) } }
    },
  })
  return {
    sqlite,
    prepare: (sql) => statement(sql),
    // D1'de batch tek işlemdir: ya hepsi ya hiçbiri.
    batch: async (statements) => {
      sqlite.exec('BEGIN')
      try {
        const out = statements.map((s) => s._run())
        sqlite.exec('COMMIT')
        return out
      } catch (e) {
        sqlite.exec('ROLLBACK')
        throw e
      }
    },
    close: () => {
      if (sqlite.isOpen) sqlite.close()
    },
  }
}

/** Veritabanını açar (dosya yolu ya da ':memory:'), göçleri uygular, D1 arayüzünü döndürür. */
export function openD1(path, { migrationsDir, skip = [] } = {}) {
  const sqlite = new DatabaseSync(path)
  if (path !== ':memory:') {
    // Aynı anda okuyan ve yazan istekler birbirini bekletmesin; kısa kilitlerde hata yerine bekle.
    sqlite.exec('PRAGMA journal_mode = WAL')
    sqlite.exec('PRAGMA busy_timeout = 5000')
  }
  if (migrationsDir) applyMigrations(sqlite, migrationsDir, { skip })
  return d1From(sqlite)
}
