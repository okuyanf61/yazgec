// Uygulamanın sürümü. Derlemede package.json'daki sürüm yerine konur (vite.config.js);
// derleme dışında (testler) 'dev' olur.
/* global __APP_VERSION__ */
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'

export const RELEASES_URL = 'https://github.com/okuyanf61/yazgec/releases'
