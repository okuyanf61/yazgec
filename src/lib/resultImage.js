// Sonucun resmi: skor tablosu tarayıcıda bir tuvale çizilir, sunucuya hiçbir şey gitmez.
// resultModel resmin içeriğini (saf veri) çıkarır; drawResult onu çizer. Resim her zaman açık
// (kağıt) renklerdedir: mesajlaşma uygulamasında küçükken de okunsun. Ad yazısı, kazananın adı
// ve toplamlar okey taşı olarak çizilir.

import { entryOf, handScore, sessionResult, sides as sidesOf } from './scoring.js'
import { SITE_NAME, SITE_SLUG } from './site.js'

const fmt = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n))
const joinNames = (names) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}`

const dateText = (iso) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

/**
 * Resmin içeriği.
 * `partiIndex` verilirse o partinin elleri, verilmezse bütün oturumun partileri satır olur.
 * Dönen: { title, date, kicker, headline, won, meta, columns, rows, total, sides, footer }
 * won: başlıkta kazanan(lar) var; ad taşlarla yazılır.
 */
export function resultModel(session, { partiIndex = null, host = '' } = {}) {
  const r = sessionResult(session)
  const isTeam = session.mode === 'team'
  const sideName = Object.fromEntries(r.sides.map((s) => [s.id, s.name]))
  const sideOfPlayer = Object.fromEntries(r.sides.flatMap((s, i) => s.playerIds.map((id) => [id, { id: s.id, index: i }])))
  const played = session.partis.filter((p) => p.hands.length > 0)
  const handCount = played.reduce((n, p) => n + p.hands.length, 0)
  const byParti = partiIndex !== null
  // Oyun türü ve çeşidi: "Tekli, cezalı".
  const kind = `${isTeam ? 'Eşli' : 'Tekli'}, ${session.cezasiz === true ? 'cezasız' : 'cezalı'}`
  const parti = byParti ? session.partis[partiIndex] : null
  const pr = byParti ? r.partiResults[partiIndex] : null

  let kicker
  let headline
  let winners = []
  if (r.done && (!byParti || session.partis.length === 1)) {
    winners = r.champions
    kicker = r.champion ? 'Şampiyon' : 'Berabere'
    headline = joinNames(winners.map((id) => sideName[id]))
  } else if (byParti && pr.done) {
    winners = pr.winners
    kicker = pr.winner ? `${partiIndex + 1}. partiyi alan` : `${partiIndex + 1}. parti berabere`
    headline = joinNames(winners.map((id) => sideName[id]))
  } else {
    kicker = 'Oyun sürüyor'
    headline = joinNames(r.sides.map((s) => s.name))
  }

  const columns = session.players.map((p) => ({
    id: p.id,
    name: p.name,
    team: isTeam ? sideOfPlayer[p.id].index : null,
    lead: winners.includes(sideOfPlayer[p.id].id),
  }))
  const cells = (totals) => session.players.map((p) => totals[p.id])

  let rows
  let total
  let meta
  if (byParti) {
    rows = parti.hands.map((hand, i) => {
      const row = { label: String(i + 1), cells: session.players.map((p) => handScore(hand, p.id)) }
      // Rekor yalnızca yapılan elde işaretlenir; rekorsuz satırda alan hiç yoktur.
      const rekor = session.players.map((p) => entryOf(hand, p.id).rekor)
      return rekor.some(Boolean) ? { ...row, rekor } : row
    })
    total = { label: 'Toplam', cells: cells(pr.playerTotals) }
    meta = `${kind} · ${session.partis.length > 1 ? `${partiIndex + 1}. parti, ` : ''}${parti.hands.length} el`
  } else {
    rows = session.partis
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.hands.length > 0)
      .map(({ i }) => ({ label: `${i + 1}. parti`, cells: cells(r.partiResults[i].playerTotals) }))
    total = { label: 'Genel', cells: cells(r.playerTotals) }
    meta = `${kind} · ${played.length} parti, ${handCount} el`
  }

  // Taraf özeti: eşli oyunda çift toplamları; birden fazla partide alınan parti sayısı.
  const showWins = !byParti && played.length > 1
  const sides =
    isTeam || showWins
      ? r.sides.map((s, i) => ({
          name: s.name,
          team: isTeam ? i : null,
          total: byParti ? pr.totals[s.id] : r.totals[s.id],
          partiWins: showWins ? r.partiWins[s.id] : null,
          lead: winners.includes(s.id),
        }))
      : []

  return {
    title: SITE_NAME,
    date: dateText(session.createdAt),
    kicker,
    headline,
    won: winners.length > 0,
    meta,
    columns,
    rows,
    total,
    sides,
    // Resim kendi tanıtımını yapar: gören, skoru nerede tutacağını bilir.
    footer: [host && `Sen de skor tut: ${host}`, 'Düşük puan kazanır.'].filter(Boolean),
  }
}

export const resultFileName = (session, partiIndex = null) =>
  `${SITE_SLUG}-${String(session.createdAt || '').slice(0, 10) || 'sonuc'}${partiIndex === null ? '' : `-parti-${partiIndex + 1}`}.png`

// ---- Çizim (yalnızca tarayıcı) ----

const C = {
  bg: '#f6f5ef',
  card: '#ffffff',
  ink: '#14161a',
  muted: '#6a6f78',
  line: '#d8d6cb',
  good: '#3f6b0a',
  fill: '#c8f169',
  onFill: '#1b2406',
  team: ['#3f4bbf', '#b5471b'],
  tile: '#fbf5e2',
  tile2: '#efe5c8',
  tileEdge: '#b5a981',
  tileInk: '#1b1b1b',
  tileColors: ['#d3261c', '#1b1b1b', '#1d5cc0', '#b97f00'],
}
const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif"
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"

export const IMAGE_WIDTH = 1080
const PAD = 64

/** Resmin ölçüleri: satır sayısına göre yükseklik. Çizimle aynı sayıları kullanır. */
export function resultLayout(model) {
  const rowH = model.rows.length > 14 ? 52 : 66
  const head = 132 // başlık ve çizgi
  const hero = 268 // sonuç: küçük başlık, ad (taşlarla), açıklama
  const tableHead = 76
  const totalH = 96
  const sideH = model.sides.length ? 28 + model.sides.length * 72 : 0
  const foot = 104
  const height = head + hero + tableHead + model.rows.length * rowH + totalH + sideH + foot
  return { width: IMAGE_WIDTH, height, rowH, head, hero, tableHead, totalH, sideH, foot }
}

/** Yazıyı verilen genişliğe sığana kadar küçültür; yine sığmazsa sonuna … koyar. */
function fitText(ctx, text, maxWidth, size, minSize, font) {
  let s = size
  ctx.font = font(s)
  while (s > minSize && ctx.measureText(text).width > maxWidth) {
    s -= 2
    ctx.font = font(s)
  }
  let out = text
  while (out.length > 1 && ctx.measureText(out).width > maxWidth) out = `${out.slice(0, -2).trimEnd()}…`
  return out
}

/** Köşeleri yuvarlak dikdörtgen yolu (eski tarayıcılarda roundRect yok). */
function roundedPath(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Okey taşı: altında kalınlık payı olan fildişi dikdörtgen. `tilt` derece cinsinden hafif eğim. */
function drawTile(ctx, x, y, w, h, { tilt = 0 } = {}) {
  const r = Math.min(w, h) * 0.16
  const edge = Math.max(4, Math.round(h * 0.08))
  ctx.save()
  ctx.translate(x + w / 2, y + h / 2)
  ctx.rotate((tilt * Math.PI) / 180)
  roundedPath(ctx, -w / 2, -h / 2 + edge, w, h, r)
  ctx.fillStyle = C.tileEdge
  ctx.fill()
  const fill = ctx.createLinearGradient(0, -h / 2, 0, h / 2)
  fill.addColorStop(0, C.tile)
  fill.addColorStop(1, C.tile2)
  roundedPath(ctx, -w / 2, -h / 2, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.restore()
}

/** Bir kelimeyi taş taş yazar; sağ kenarın x'ini döndürür. */
function drawTileWord(ctx, word, x, y, tileW, tileH, { font, colorAt, tilts = [] }) {
  const gap = tileW * 0.12
  ;[...word].forEach((ch, i) => {
    const tx = x + i * (tileW + gap)
    const tilt = tilts[i % tilts.length] || 0
    drawTile(ctx, tx, y, tileW, tileH, { tilt })
    ctx.save()
    ctx.translate(tx + tileW / 2, y + tileH / 2)
    ctx.rotate((tilt * Math.PI) / 180)
    ctx.fillStyle = colorAt(i)
    ctx.font = font(tileH * 0.6)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(ch, 0, tileH * 0.03)
    ctx.restore()
  })
  ctx.textBaseline = 'alphabetic'
  return x + [...word].length * (tileW + gap) - gap
}

const upper = (text) => text.toLocaleUpperCase('tr')

/** Modeli tuvale çizer ve tuvali döndürür. */
export function drawResult(canvas, model) {
  const L = resultLayout(model)
  canvas.width = L.width
  canvas.height = L.height
  const ctx = canvas.getContext('2d')
  const W = L.width
  const right = W - PAD
  const serif = (weight) => (s) => `${weight} ${s}px ${SERIF}`
  const sans = (weight) => (s) => `${weight} ${s}px ${SANS}`
  const rule = (y, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(PAD, y, W - PAD * 2, h)
  }

  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, W, L.height)
  ctx.textBaseline = 'alphabetic'

  // Başlık
  // Ad yazısı: uygulamanın adı okey taşlarıyla.
  drawTileWord(ctx, upper(model.title), PAD, 34, 44, 60, {
    font: sans(800),
    colorAt: (i) => [C.tileColors[0], C.tileColors[1], C.tileColors[2], C.tileColors[3], C.tileColors[0], C.tileColors[2]][i % 6],
    tilts: [-4, 2, -1, 3, -2, 4],
  })
  ctx.textAlign = 'right'
  ctx.fillStyle = C.muted
  ctx.font = sans(400)(30)
  ctx.fillText(model.date, right, 94)
  rule(122, 4, C.ink)

  // Sonuç
  let y = L.head
  ctx.textAlign = 'left'
  ctx.fillStyle = C.muted
  ctx.font = sans(600)(32)
  ctx.fillText(model.kicker, PAD, y + 62)
  // Kazananın adı taşlarla yazılır; sığmayacak kadar uzunsa ya da kazanan yoksa düz yazıyla.
  const words = upper(model.headline.replace(/[,.;]/g, ' ')).split(/\s+/).filter(Boolean)
  const letters = words.reduce((n, w) => n + [...w].length, 0)
  const tileW = Math.min(84, (W - PAD * 2) / (letters * 1.12 + (words.length - 1) * 0.6))
  if (model.won && tileW >= 34) {
    const tileH = tileW * 1.32
    let x = PAD
    let k = 0
    for (const word of words) {
      const start = k
      x = drawTileWord(ctx, word, x, y + 80, tileW, tileH, {
        font: sans(800),
        colorAt: (i) => [C.tileColors[0], C.tileColors[2], C.tileColors[3], C.tileColors[1]][(start + i) % 4],
      })
      k += [...word].length
      x += tileW * 0.6
    }
  } else {
    ctx.fillStyle = C.ink
    const headline = fitText(ctx, model.headline, W - PAD * 2, 84, 44, serif(700))
    ctx.fillText(headline, PAD, y + 168)
  }
  ctx.textAlign = 'left'
  ctx.fillStyle = C.muted
  ctx.font = sans(400)(30)
  ctx.fillText(model.meta, PAD, y + 240)
  y += L.hero

  // Tablo
  const labelW = 190
  const colW = (W - PAD * 2 - labelW) / model.columns.length
  const colRight = (i) => PAD + labelW + colW * (i + 1) - 18
  const tableTop = y
  const tableBottom = y + L.tableHead + model.rows.length * L.rowH + L.totalH
  ctx.fillStyle = C.card
  ctx.fillRect(PAD, tableTop, W - PAD * 2, tableBottom - tableTop)
  model.columns.forEach((col, i) => {
    if (!col.lead) return
    ctx.fillStyle = C.fill
    ctx.fillRect(PAD + labelW + colW * i, tableTop, colW, tableBottom - tableTop)
  })

  ctx.textAlign = 'left'
  ctx.fillStyle = C.muted
  ctx.font = sans(600)(26)
  ctx.fillText(model.rows.length && /parti/.test(model.rows[0].label) ? 'Parti' : 'El', PAD + 18, y + 50)
  model.columns.forEach((col, i) => {
    ctx.textAlign = 'right'
    ctx.fillStyle = col.lead ? C.onFill : C.ink
    const name = fitText(ctx, col.name, colW - (col.team === null ? 30 : 60), 38, 24, serif(700))
    ctx.fillText(name, colRight(i), y + 50)
    if (col.team !== null) {
      const w = ctx.measureText(name).width
      ctx.fillStyle = C.team[col.team]
      ctx.beginPath()
      ctx.arc(colRight(i) - w - 18, y + 38, 8, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  y += L.tableHead
  rule(y - 4, 4, C.ink)

  const numSize = L.rowH > 60 ? 38 : 32
  model.rows.forEach((row, r) => {
    const base = y + L.rowH * r + L.rowH / 2 + numSize * 0.36
    ctx.textAlign = 'left'
    ctx.fillStyle = C.muted
    ctx.font = sans(500)(numSize - 8)
    ctx.fillText(row.label, PAD + 18, base)
    ctx.textAlign = 'right'
    ctx.font = sans(500)(numSize)
    row.cells.forEach((n, i) => {
      ctx.fillStyle = n < 0 ? C.good : C.ink
      ctx.fillText(fmt(n), colRight(i), base)
      if (row.rekor?.[i]) {
        // Tablodaki sarı rekor taşının karşılığı: sayının solunda küçük bir taş, içinde yıldız.
        const tw = numSize * 0.62
        const th = numSize * 0.8
        const tx = colRight(i) - ctx.measureText(fmt(n)).width - tw - 10
        drawTile(ctx, tx, base - numSize * 0.36 - th / 2 - 2, tw, th)
        ctx.save()
        ctx.textAlign = 'center'
        ctx.fillStyle = C.tileColors[3]
        ctx.font = sans(800)(numSize * 0.5)
        ctx.fillText('★', tx + tw / 2, base - numSize * 0.36 + numSize * 0.17 - 2)
        ctx.restore()
      }
    })
    if (r < model.rows.length - 1) rule(y + L.rowH * (r + 1) - 1, 2, C.line)
  })
  y += model.rows.length * L.rowH
  rule(y, 4, C.ink)

  ctx.textAlign = 'left'
  ctx.fillStyle = C.muted
  ctx.font = sans(600)(28)
  ctx.fillText(model.total.label, PAD + 18, y + 62)
  ctx.textAlign = 'right'
  // Toplamlar: her biri bir taş.
  model.total.cells.forEach((n, i) => {
    const tx = PAD + labelW + colW * i + 10
    drawTile(ctx, tx, y + 14, colW - 20, 62)
    ctx.textAlign = 'center'
    ctx.fillStyle = n < 0 ? C.good : C.tileInk
    fitText(ctx, fmt(n), colW - 44, 46, 28, sans(800))
    ctx.fillText(fmt(n), tx + (colW - 20) / 2, y + 62)
  })
  ctx.textAlign = 'right'
  y += L.totalH
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 3
  ctx.strokeRect(PAD + 1.5, tableTop + 1.5, W - PAD * 2 - 3, tableBottom - tableTop - 3)

  // Taraflar
  if (model.sides.length) {
    y += 28
    model.sides.forEach((side, i) => {
      const base = y + 72 * i + 50
      let x = PAD
      if (side.team !== null) {
        ctx.fillStyle = C.team[side.team]
        ctx.beginPath()
        ctx.arc(PAD + 10, base - 13, 10, 0, Math.PI * 2)
        ctx.fill()
        x += 36
      }
      ctx.textAlign = 'right'
      ctx.fillStyle = side.total < 0 ? C.good : C.ink
      ctx.font = sans(800)(44)
      const totalText = fmt(side.total)
      ctx.fillText(totalText, right, base)
      let taken = ctx.measureText(totalText).width + 28
      if (side.partiWins !== null) {
        ctx.fillStyle = C.muted
        ctx.font = sans(500)(30)
        const wins = `${side.partiWins} parti`
        ctx.fillText(wins, right - taken, base - 2)
        taken += ctx.measureText(wins).width + 28
      }
      ctx.textAlign = 'left'
      ctx.fillStyle = C.ink
      const name = fitText(ctx, side.name, right - taken - x, 40, 26, serif(700))
      ctx.fillText(name, x, base)
    })
    y += model.sides.length * 72
  }

  // Alt satır
  rule(L.height - L.foot + 28, 2, C.line)
  ctx.fillStyle = C.muted
  ctx.font = sans(500)(28)
  ctx.textAlign = 'left'
  ctx.fillText(model.footer[0] || '', PAD, L.height - 40)
  if (model.footer[1]) {
    ctx.textAlign = 'right'
    ctx.fillText(model.footer[1], right, L.height - 40)
  }
  return canvas
}

/** Tuvali PNG dosyasına çevirir. */
export function canvasToFile(canvas, name) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('resim üretilemedi'))
      else resolve(new File([blob], name, { type: 'image/png' }))
    }, 'image/png')
  })
}
