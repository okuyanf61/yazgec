import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import sitePlugin from './tools/site-plugin.js'

// Sürüm package.json'dan gelir; onu yayın sırasında semantic-release günceller (.releaserc.json).
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

export default defineConfig({
  plugins: [react(), sitePlugin()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Geliştirirken API, yanında çalışan `wrangler dev`e (8787) gider.
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
})
