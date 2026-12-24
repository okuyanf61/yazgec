import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import sitePlugin from './tools/site-plugin.js'

export default defineConfig({
  plugins: [react(), sitePlugin()],
  // Geliştirirken API, yanında çalışan `wrangler dev`e (8787) gider.
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
})
