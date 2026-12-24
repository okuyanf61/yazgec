import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { APP_VERSION, RELEASES_URL } from '../src/lib/version.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('sürüm derlemede package.json\'dan gelir; derleme dışında "dev" olur', () => {
  assert.equal(APP_VERSION, 'dev')
  const config = read('../vite.config.js')
  assert.match(config, /__APP_VERSION__: JSON\.stringify\(version\)/)
  assert.match(JSON.parse(read('../package.json')).version, /^\d+\.\d+\.\d+/)
})

test('sürüm yayını: yalnızca main, sürüm commit\'i package.json ve CHANGELOG\'u geri yazar', () => {
  const rc = JSON.parse(read('../.releaserc.json'))
  assert.deepEqual(rc.branches, ['main'])
  const git = rc.plugins.find((p) => Array.isArray(p) && p[0] === '@semantic-release/git')[1]
  assert.deepEqual(git.assets, ['CHANGELOG.md', 'package.json', 'package-lock.json'])
  // Sürüm commit'i de derlenmeli ki sayfadaki numara güncellensin: mesajda derlemeyi atlatan işaret olmaz.
  assert.ok(!/skip ci|ci skip/i.test(git.message))
  const npm = rc.plugins.find((p) => Array.isArray(p) && p[0] === '@semantic-release/npm')[1]
  assert.equal(npm.npmPublish, false)
  assert.ok(RELEASES_URL.endsWith('/releases'))
})
