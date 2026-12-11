// Renders the Agent Archive app icon (1024×1024 PNG) programmatically.
// Source of truth for the brand mark — regenerate with:
//   node scripts/make-icon.mjs [variant]
// Variants: "monogram" (default) — a geometric "A" on an indigo→violet
// gradient rounded square; "stack" — three archive layers.
// Feed the PNG to `pnpm exec tauri icon src-tauri/app-icon.png`.

import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const SIZE = 1024
const VARIANTS = ['monogram', 'stack']
const variant = process.argv[2] ?? 'monogram'
if (!VARIANTS.includes(variant)) {
  console.error(`unknown variant "${variant}", expected one of: ${VARIANTS.join(', ')}`)
  process.exit(1)
}

// ---------- geometry helpers ----------
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const mix = (a, b, t) => a + (b - a) * t

/** Signed distance to a rounded rectangle centred at (cx, cy). */
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r)
  const qy = Math.abs(py - cy) - (hh - r)
  const ax = Math.max(qx, 0)
  const ay = Math.max(qy, 0)
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r
}

/** Signed distance to a capsule (thick line segment). */
function sdSegment(px, py, ax, ay, bx, by, r) {
  const pax = px - ax
  const pay = py - ay
  const bax = bx - ax
  const bay = by - ay
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1)
  return Math.hypot(pax - bax * h, pay - bay * h) - r
}

/** Antialiased coverage from a signed distance (1 px soft edge). */
const cov = (d) => clamp(0.5 - d, 0, 1)

// ---------- design tokens ----------
const BG_RADIUS = 228 // ≈22% — the macOS/squircle feel, but platform-neutral
const TOP = [91, 91, 214] // #5B5BD6 indigo
const BOTTOM = [139, 92, 246] // #8B5CF6 violet
const GLYPH_TOP = [255, 255, 255]
const GLYPH_BOTTOM = [236, 233, 255]

// Cropped glyph coverage at (x, y), 0..1.
function glyphAt(x, y) {
  if (variant === 'stack') {
    let a = 0
    // bottom (widest) → top (narrowest): an archive stack that reads as "A"
    const layers = [
      { cy: 656, hw: 262, alpha: 0.98 },
      { cy: 512, hw: 200, alpha: 0.8 },
      { cy: 368, hw: 138, alpha: 0.62 },
    ]
    for (const l of layers) {
      a = Math.max(a, cov(sdRoundRect(x, y, SIZE / 2, l.cy, l.hw, 52, 52)) * l.alpha)
    }
    return a
  }
  // monogram: geometric "A" — two legs + crossbar, rounded caps
  const apex = [512, 280]
  const left = [292, 752]
  const right = [732, 752]
  const stroke = 70 // half thickness
  let d = Math.min(
    sdSegment(x, y, apex[0], apex[1], left[0], left[1], stroke),
    sdSegment(x, y, apex[0], apex[1], right[0], right[1], stroke),
  )
  // crossbar spans exactly between the legs' inner edges at its height,
  // so it merges cleanly without bulging past the outer silhouette
  d = Math.min(d, sdSegment(x, y, 512 - 77, 610, 512 + 77, 610, 52))
  return cov(d)
}

// ---------- rasterise ----------
const px = Buffer.alloc(SIZE * SIZE * 4)
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4
    const bgA = cov(sdRoundRect(x, y, SIZE / 2, SIZE / 2, SIZE / 2, SIZE / 2, BG_RADIUS))
    if (bgA <= 0) continue

    // diagonal gradient + soft top-left highlight
    const t = clamp((x + y) / (2 * SIZE), 0, 1)
    let r = mix(TOP[0], BOTTOM[0], t)
    let g = mix(TOP[1], BOTTOM[1], t)
    let b = mix(TOP[2], BOTTOM[2], t)
    const hl = Math.max(0, 1 - Math.hypot(x - 296, y - 248) / 820) * 0.16
    r = mix(r, 255, hl)
    g = mix(g, 255, hl)
    b = mix(b, 255, hl)

    // glyph, painted with a gentle vertical white gradient
    const ga = glyphAt(x, y)
    if (ga > 0) {
      const gt = clamp(y / SIZE, 0, 1)
      const gr = mix(GLYPH_TOP[0], GLYPH_BOTTOM[0], gt)
      const gg = mix(GLYPH_TOP[1], GLYPH_BOTTOM[1], gt)
      const gb = mix(GLYPH_TOP[2], GLYPH_BOTTOM[2], gt)
      r = mix(r, gr, ga)
      g = mix(g, gg, ga)
      b = mix(b, gb, ga)
    }

    px[i] = Math.round(r)
    px[i + 1] = Math.round(g)
    px[i + 2] = Math.round(b)
    px[i + 3] = Math.round(bgA * 255)
  }
}

// ---------- PNG encoding ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()
function crc32(buf) {
  let c = -1
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

const raw = Buffer.alloc(SIZE * (1 + SIZE * 4))
for (let y = 0; y < SIZE; y++) {
  raw[y * (1 + SIZE * 4)] = 0 // filter: none
  px.copy(raw, y * (1 + SIZE * 4) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
}
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

const out = variant === 'monogram' ? 'src-tauri/app-icon.png' : `src-tauri/app-icon-${variant}.png`
writeFileSync(out, png)
console.log(`wrote ${out} (${png.length} bytes)`)
