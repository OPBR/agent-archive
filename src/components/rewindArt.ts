import type { RewindCard } from '../lib/rewind'
import { dayLabel } from '../lib/rewind'
import type { TFunc } from '../lib/i18n'
type Ctx = CanvasRenderingContext2D
const tau = Math.PI * 2
const sequence = (n: number) => Array.from({ length: n }, (_, i) => i)
function circle(c: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
}
function txt(
  c: Ctx,
  s: string,
  x: number,
  y: number,
  size: number,
  col = '#fafaff',
  w = 600,
  align: CanvasTextAlign = 'left',
) {
  c.fillStyle = col
  c.textAlign = align
  c.font = w + ' ' + size + 'px Arial, "Microsoft YaHei", sans-serif'
  c.fillText(s, x, y)
}
function rect(c: Ctx, x: number, y: number, w: number, h: number, col: string, r = 4) {
  c.fillStyle = col
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}
function glow(c: Ctx, x: number, y: number, r: number, col: string) {
  let g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, col)
  g.addColorStop(1, 'transparent')
  circle(c, x, y, r, g)
}
export const art = document.createElement('canvas')
art.width = art.height = 1200
const path = (t: number) => [
  146 * (Math.sin(t) + 2 * Math.sin(2 * t)),
  146 * (Math.cos(t) - 2 * Math.cos(2 * t)) + 57,
  -170 * Math.sin(3 * t),
]
function sculpture() {
  const c = art.getContext('2d')!
  c.translate(600, 600)
  glow(c, 0, 0, 600, '#5841ff70')
  for (let i = 1; i < 140; i++) circle(c, Math.sin(i * 912) * 537, Math.cos(i * 17) * 511, (i % 4) * 0.65, '#edeaff90')
  const n = 660
  const mesh = sequence(n + 1).map((i) => {
    let t = (i * tau) / n,
      [x, y, z] = path(t),
      [u, v, h] = path(t + 0.001),
      a = Math.atan2(v - y, u - x),
      b = Math.atan2(h - z, Math.hypot(v - y, u - x))
    return sequence(65).map((j) => {
      let r = (j * tau) / 64,
        R = 91 + 10 * Math.cos(t * 6),
        X = R * Math.cos(r),
        Y = R * Math.sin(r) * Math.sin(b)
      return [
        x - X * Math.sin(a) - Y * Math.cos(a),
        y + X * Math.cos(a) - Y * Math.sin(a),
        z + R * Math.sin(r) * Math.cos(b),
      ]
    })
  })
  const tiles = []
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 64; j++) {
      let p = mesh[i][j],
        q = mesh[i + 1][j],
        r = mesh[i + 1][j + 1],
        s = mesh[i][j + 1]
      tiles.push({ p, q, r, s, i, j, z: (p[2] + r[2]) / 2 })
    }
  tiles.sort((a, b) => a.z - b.z)
  for (let { p, q, r, s, i, j, z } of tiles) {
    let a = (i * tau) / n,
      b = (j * tau) / 64,
      L =
        26 +
        24 * Math.sin(b) +
        19 * Math.cos(b * 3 + a * 4) +
        z * 0.044 +
        11 * Number(i % 4 === 0) +
        22 * Math.pow(Math.cos(b * 2 - a), 12)
    let H = 239 + 53 * Math.sin(a * 3 + b * 0.75) + 18 * Math.cos(b * 3)
    c.fillStyle = c.strokeStyle = 'hsl(' + H + ' 95% ' + Math.max(14, Math.min(93, L)) + '%)'
    c.lineWidth = 1.35
    c.beginPath()
    c.moveTo(p[0], p[1])
    for (let k of [q, r, s]) c.lineTo(k[0], k[1])
    c.closePath()
    c.fill()
    c.stroke()
  }
  for (let [x, y, k] of [
    [357, -333, 46],
    [-383, -231, 23],
    [-319, 387, 34],
    [420, 241, 20],
  ]) {
    c.save()
    c.translate(x, y)
    c.scale(k, k)
    c.fillStyle = '#ddfff6'
    c.beginPath()
    c.moveTo(0, -1)
    for (let i = 0; i < 4; i++) {
      c.quadraticCurveTo(0, 0, 1, 0)
      c.rotate(Math.PI / 2)
    }
    c.fill()
    c.restore()
  }
}
sculpture()

export function heat(c: Ctx, a: RewindCard, x = 0, y = 0, w = 1060) {
  const offset = (new Date(a.year, 0, 1).getDay() + 6) % 7
  const d = w / Math.ceil((offset + a.counts.length) / 7),
    max = Math.max(...a.counts)
  a.counts.forEach((n, i) => {
    const k = i + offset
    const color = ['#514aa0', '#8176eb', '#a69aff', '#73d3ce', '#b6f8df'][
      Math.floor((4 * Math.log1p(n)) / Math.log1p(max))
    ]
    rect(c, x + Math.floor(k / 7) * d, y + (k % 7) * d, d * 0.8, d * 0.8, n ? color : '#292840', d * 0.16)
  })
}
export function clock(c: Ctx, hours: number[]) {
  c.save()
  c.translate(400, 335)
  const max = Math.max(...hours)
  hours.forEach((n, i) => {
    const a = (tau * i) / 24,
      h = (n / max) * 145
    c.save()
    c.rotate(a)
    if (h) rect(c, -12, -150 - h, 24, h, n === max ? '#b6f8df' : '#9786fa', 11)
    c.restore()
    if (i % 6 === 0)
      txt(c, String(i).padStart(2, '0'), 305 * Math.sin(a), -305 * Math.cos(a) + 12, 36, '#cac5ed', 500, 'center')
  })
  c.restore()
}
export function drawCard(
  c: Ctx,
  a: RewindCard,
  kind: number,
  brand: boolean,
  daily: boolean,
  t: TFunc,
  locale: string,
) {
  const mint = '#b6f8df',
    gray = '#bcbad8'
  const dateRange = dayLabel(a.year, a.first, locale) + ' – ' + dayLabel(a.year, a.last, locale)
  const number = (v: number) => v.toLocaleString(locale)
  const center = (s: string, y: number, size: number, col = gray) => {
    c.textAlign = 'center'
    c.fillStyle = col
    c.font = 'bold ' + size + 'px Arial, "Microsoft YaHei", sans-serif'
    c.fillText(s, 540, y, 950)
  }
  c.fillStyle = ['#111126', '#20124b', '#15131a'][kind]
  c.fillRect(0, 0, 1080, 1440)
  glow(c, 830, 280, 840, ['#5542b577', '#8b4bfaaa', '#eb643053'][kind])
  txt(c, '◀◀   REWIND   /   ' + a.year, 72, 100, 33, mint, 700)
  txt(c, t('rwLocal'), 1008, 100, 30, gray, 500, 'right')
  if (kind === 0) {
    c.drawImage(art, 505, 138, 562, 562)
    txt(c, String(a.days), 55, 473, 245)
    txt(c, t('rwDays'), 74, 558, 47)
    const values = [a.sessions, a.messages, a.projectCount]
    ;[t('rwSessions'), t('rwMessages'), t('rwProject')].forEach((s, i) => {
      const n = number(values[i])
      txt(c, n, 72 + i * 324, 775, Math.min(76, 470 / n.length))
      txt(c, s, 74 + i * 324, 842, 34, gray, 400)
    })
    if (daily) heat(c, a, 72, 935, 936)
    else center(t('rwStreak', { n: a.streak }), 1040, 59, mint)
    txt(c, a.agents[0].name, 72, 1230, 52)
    txt(c, a.agents[0].percent + '%', 1008, 1230, 53, a.agents[0].color, 700, 'right')
  } else if (kind === 1) {
    c.drawImage(art, 105, 110, 870, 870)
    center(t('rwPersona'), 1008, 39, mint)
    center(t(a.persona), 1151, 114, '#fafaff')
    center(t('rwCaption', { year: a.year, days: a.days, messages: number(a.messages) }), 1253, 40)
  } else {
    txt(c, t('rwRank'), 72, 273, 91)
    txt(c, t('rwRatio'), 76, 346, 36, gray, 400)
    const list = a.agents.slice(0, 5)
    if (list.length <= 2) c.drawImage(art, 285, 760, 510, 510)
    list.forEach(({ name, percent, color }, i) => {
      const y = 510 + 163 * i
      txt(c, '0' + (i + 1), 73, y, 39, color)
      txt(c, name, 166, y, 54)
      txt(c, percent + '%', 1008, y, 54, color, 700, 'right')
      rect(c, 74, y + 40, 930, 26, '#ffffff18', 13)
      if (percent) rect(c, 74, y + 40, (930 * percent) / 100, 26, color, 13)
    })
  }
  rect(c, 72, 1310, 936, 2, '#ffffff33')
  txt(c, brand ? 'Agent Archive   /   archive.opbr.xyz' : 'AI CODING REWIND', 72, 1382, 31, gray)
  txt(c, dateRange, 1008, 1382, 30, gray, 500, 'right')
}
