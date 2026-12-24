import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { userIsBusy } from '../src/lib/update.js'
import { wrapFocusIndex } from '../src/lib/panel.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

/** Kaynaktaki useEffect çağrıları: [{ body, deps }]. Parantez sayarak ayrıştırır. */
function effects(source) {
  const out = []
  let from = 0
  for (;;) {
    const start = source.indexOf('useEffect(', from)
    if (start < 0) break
    let depth = 0
    let end = start + 'useEffect'.length
    for (; end < source.length; end++) {
      if (source[end] === '(') depth += 1
      else if (source[end] === ')' && --depth === 0) break
    }
    const call = source.slice(start, end + 1)
    const deps = /,\s*(\[[^\]]*\])\s*,?\s*\)$/.exec(call)
    out.push({ body: call, deps: deps ? deps[1].replace(/\s+/g, '') : null })
    from = end
  }
  return out
}

test('odak yalnızca açılışta verilir: odak veren hiçbir etki yeniden çizimde tekrar çalışmaz', () => {
  // Arka plandaki güncellemeler (yoklama, eşitleme) ekranı yeniden çizer. Odak veren bir etki
  // her çizimde değişen bir değere bağlıysa, yazılan kutunun odağı kaybolur ve telefonda klavye kapanır.
  const dir = new URL('../src/components/', import.meta.url)
  const files = [
    ...readdirSync(dir).map((f) => `../src/components/${f}`),
    '../src/lib/panel.js',
    '../src/App.jsx',
  ]
  // Tema menüsünde odak etkinin kendisinde değil, Escape tuşunun işleyicisinde verilir ve etki
  // yalnızca menü açılıp kapanınca (kendi durumu) yeniden kurulur; arka plan güncellemesine bağlı değildir.
  const allowed = { '../src/components/ThemeToggle.jsx': '[open]' }
  let checked = 0
  for (const file of files) {
    for (const effect of effects(read(file))) {
      if (!/\.focus\(\)/.test(effect.body)) continue
      checked += 1
      if (allowed[file] === effect.deps) continue
      assert.equal(effect.deps, '[]', `${file}: odak veren etki yalnızca açılışta çalışmalı (bağımlılık: ${effect.deps})`)
    }
  }
  assert.ok(checked >= 2, 'odak veren etkiler bulunmalı (ayrıştırıcı çalışıyor mu?)')
})

test('ayrıştırıcı, yeniden çizimde tekrar çalışan odak etkisini yakalar', () => {
  const bad = `useEffect(() => {\n  ref.current?.focus()\n  return () => cleanup()\n}, [onClose])`
  assert.deepEqual(effects(bad).map((e) => e.deps), ['[onClose]'])
  const good = `useEffect(() => { ref.current?.focus() }, [])`
  assert.deepEqual(effects(good).map((e) => e.deps), ['[]'])
  assert.deepEqual(effects('useEffect(() => { a(); })').map((e) => e.deps), [null])
})

test('bölmeler ortak davranışı kullanır; kapatma fonksiyonu etkinin bağımlılığı değildir', () => {
  for (const name of ['AskPanel', 'SharePanel', 'HandDetail', 'ConfirmDialog', 'HandSheet', 'ChampionMoment', 'Board']) {
    const source = read(`../src/components/${name}.jsx`)
    assert.ok(source.includes('usePanel('), `${name} usePanel kullanmalı`)
    assert.ok(!/\[onClose\]|\[onCancel\]/.test(source), `${name}: kapatma fonksiyonuna bağlı etki olmamalı`)
  }
  const panel = read('../src/lib/panel.js')
  assert.ok(panel.includes('closeRef.current = onClose'))
})

test('yeni sürüme geçiş yenilemesi kullanıcı meşgulken bekler', () => {
  const doc = (selectorHit, active) => ({ querySelector: () => (selectorHit ? {} : null), activeElement: active })
  assert.equal(userIsBusy(doc(false, { tagName: 'BODY' }), 0), false)
  assert.equal(userIsBusy(doc(false, null), 0), false)
  // Açık bir bölme ya da onay penceresi.
  assert.equal(userIsBusy(doc(true, { tagName: 'BODY' }), 0), true)
  // İçine yazılan bir alan.
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'textarea']) {
    assert.equal(userIsBusy(doc(false, { tagName }), 0), true, tagName)
  }
  assert.equal(userIsBusy(doc(false, { tagName: 'DIV', isContentEditable: true }), 0), true)
  assert.equal(userIsBusy(doc(false, { tagName: 'BUTTON' }), 0), false)
  // Açıkça tutulan iş (el girişi).
  assert.equal(userIsBusy(doc(false, { tagName: 'BODY' }), 1), true)
})

test('kipsel bölmede Tab içeride döner: kenarda sarar, dışarıdaysa içeri alır, ortada tarayıcıya bırakır', () => {
  assert.equal(wrapFocusIndex(3, 2, false), 0)
  assert.equal(wrapFocusIndex(3, 0, true), 2)
  assert.equal(wrapFocusIndex(3, 1, false), null)
  assert.equal(wrapFocusIndex(3, 1, true), null)
  assert.equal(wrapFocusIndex(3, -1, false), 0)
  assert.equal(wrapFocusIndex(3, -1, true), 2)
  assert.equal(wrapFocusIndex(0, -1, false), null)
})

test('bölmeler erişilebilirliği ortak kancadan alır: arka plan devre dışı, odak geri döner, aria-modal ekrana göre', () => {
  const panel = read('../src/lib/panel.js')
  assert.ok(panel.includes('sibling.inert = true'))
  assert.ok(panel.includes("dialog.setAttribute('aria-modal', String(modal))"))
  assert.ok(panel.includes('opener.focus()'))
  // aria-modal elle yazılmaz: geniş ekranda yan bölme kipsel değildir, tablo erişilebilir kalmalı.
  for (const f of readdirSync(new URL('../src/components/', import.meta.url))) {
    assert.ok(!read(`../src/components/${f}`).includes('aria-modal='), f)
  }
  // İzleyen ekranda sürekli değişen "Son denetim" yazısı duyuru alanında değildir.
  const viewer = read('../src/components/Viewer.jsx')
  assert.ok(/checked-at" aria-live="off"/.test(viewer))
  assert.ok(!/className=\{`banner banner-\$\{status\}`\} role="status"/.test(viewer))
  // Skor değişikliği duyurulur.
  assert.ok(/className="sr-only" role="status"/.test(read('../src/components/Board.jsx')))
})
