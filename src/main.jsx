import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { applyTheme, storedTheme } from './lib/theme.js'
import { registerServiceWorker } from './lib/update.js'
import './styles.css'

applyTheme(storedTheme(window.localStorage))
// Geliştirme sunucusunda service worker yok: dosyalar her zaman taze gelsin.
if (import.meta.env.PROD) registerServiceWorker()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
