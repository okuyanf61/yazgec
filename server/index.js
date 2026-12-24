// Kendi sunucunda çalıştırma: `node server/index.js` (ya da Docker; bkz. README).
// Ayarlar ortam değişkenleriyle verilir; hiçbiri zorunlu değildir ve gizli bilgi yoktur.
//   PORT                 dinlenecek port (varsayılan 8080)
//   HOST                 dinlenecek adres (varsayılan 0.0.0.0)
//   DATA_DIR             veritabanı dosyasının klasörü (varsayılan ./data)
//   DIST_DIR             derlenmiş dosyalar (varsayılan ./dist; önce `npm run build`)
//   SITE_URL             sitenin tam adresi, ör. https://yazgec.ornek.com (link önizlemesindeki adres için)
//   TRUST_PROXY_HEADER   ters vekil arkasındaysan istemci adresini taşıyan başlık (ör. x-forwarded-for)

import { createServer } from 'node:http'
import { existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { createApp } from './app.js'
import { openD1 } from './d1.js'
import { cleanup } from '../worker/cleanup.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const port = Number(process.env.PORT || 8080)
const host = process.env.HOST || '0.0.0.0'
const dataDir = resolve(process.env.DATA_DIR || join(root, 'data'))
const distDir = resolve(process.env.DIST_DIR || join(root, 'dist'))

if (!existsSync(join(distDir, 'index.html'))) {
  console.error(`Derlenmiş dosyalar bulunamadı: ${distDir}. Önce "npm run build" çalıştır.`)
  process.exit(1)
}
mkdirSync(dataDir, { recursive: true })

const db = openD1(join(dataDir, 'yazgec.sqlite'), { migrationsDir: new URL('../migrations/', import.meta.url) })
const app = createApp({
  db,
  assetsDir: distDir,
  trustProxyHeader: process.env.TRUST_PROXY_HEADER || '',
  siteUrl: (process.env.SITE_URL || '').replace(/\/+$/, ''),
})

// Saklama süresi: açılışta ve sonra altı saatte bir, 30 gündür güncellenmeyen oyunların verisi silinir.
const sweep = () => cleanup(db).catch((e) => console.error('temizlik', e && e.message))
sweep()
setInterval(sweep, 6 * 3600 * 1000).unref()

const server = createServer(app.listener)
server.listen(port, host, () => {
  console.log(`Yazgeç ${host}:${port} adresinde. Veri: ${join(dataDir, 'yazgec.sqlite')}`)
})

// Konteyner durdurulurken açık istekler bitsin ve veritabanı düzgün kapansın.
function shutdown() {
  server.close(async () => {
    await app.idle()
    db.close()
    process.exit(0)
  })
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
