import { ASPECT, bandChart, rgb, type Garment, type Print } from './prints'

/**
 * Draws a garment stitch by stitch on a canvas: each stitch is two small leaves, coloured from the print's chart and
 * shaded by where it sits on the tube. A whole catalogue weighs a few KB of code instead of a photo per colour.
 */
type Point = [number, number]
type Place = (row: number, col: number) => Point

const mixed = new Map<string, string>()
/** Lighter (k > 0) or towards a dark plum (k < 0). Cached: a sock asks for the same few tones thousands of times. */
export function shade(hex: string, k: number): string {
  const key = hex + k
  const known = mixed.get(key)
  if (known) return known
  const to = k < 0 ? [24, 8, 40] : [255, 255, 255]
  const colour = `rgb(${rgb(hex).map((v, i) => Math.round(v + (to[i] - v) * Math.abs(k))).join()})`
  mixed.set(key, colour)
  return colour
}
const step = (k: number) => Math.round(k * 50) / 50

export function stitches(ctx: CanvasRenderingContext2D, rows: number, cols: number, at: Place, colour: (r: number, c: number) => string, side: (c: number) => number, rib = 0) {
  const paths = new Map<string, Path2D>()
  const leaf = (fill: string, ...points: Point[]) => {
    let path = paths.get(fill)
    if (!path) paths.set(fill, (path = new Path2D()))
    points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)))
    path.closePath()
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const yarn = colour(r, c), s = side(c), edge = Math.abs(s)
      let k = -(edge > 0.9 ? 0.26 : edge > 0.74 ? 0.13 : edge > 0.5 ? 0.04 : 0) + (s > -0.5 && s < -0.05 ? 0.12 : 0)
      if (r < rib) k += c % 2 ? -0.26 : 0.06
      leaf(shade(yarn, step(k)), at(r, c + 0.03), at(r + 0.62, c + 0.5), at(r + 1.42, c + 0.5), at(r + 0.8, c + 0.03))
      leaf(shade(yarn, step(k - 0.09)), at(r, c + 0.97), at(r + 0.62, c + 0.5), at(r + 1.42, c + 0.5), at(r + 0.8, c + 0.97))
    }
  }
  for (const [fill, path] of paths) { ctx.fillStyle = fill; ctx.fill(path) }
}

export const pixelRatio = () => Math.min(2, window.devicePixelRatio || 1)
function prepare(canvas: HTMLCanvasElement, width: number, height: number) {
  const ratio = pixelRatio()
  canvas.width = Math.ceil(width * ratio)
  canvas.height = Math.ceil(height * ratio)
  const ctx = canvas.getContext('2d')
  ctx?.scale(ratio, ratio)
  return ctx
}
const tube = (cols: number) => (c: number) => ((c + 0.5) / cols) * 2 - 1

/** A sock laid flat, cuff on top, toe to the right. Rows run down the leg, round the heel and out along the foot. */
export function drawSock(canvas: HTMLCanvasElement, print: Print, width: number, cols = 24) {
  const W = (width - 6) / 2.33, leg = W * 1.75, radius = W * 0.62, foot = W * 1.15
  const ctx = prepare(canvas, width, width / ASPECT.sock)
  if (!ctx) return
  ctx.translate(3, 2)
  const pitch = (W / cols) * 0.92, bend = (radius * Math.PI) / 2, rows = Math.round((leg + bend + foot) / pitch)
  const at: Place = (r, c) => {
    const s = r * pitch, t = 0.5 - c / cols
    if (s < leg) return [W / 2 + W * (s < W * 0.3 ? 0.96 : 1) * t, s]
    if (s < leg + bend) {
      const a = (s - leg) / radius, w = t < 0 ? W * (1 + 0.3 * Math.sin(a * 2) ** 1.5) : W
      return [W / 2 + radius - radius * Math.cos(a) + Math.cos(a) * w * t, leg + radius * Math.sin(a) - Math.sin(a) * w * t]
    }
    const q = s - leg - bend, toe = (q - foot * 0.62) / (foot * 0.4)
    const w = W * (0.98 - (0.1 * q) / foot) * (toe > 0 ? Math.sqrt(Math.max(0, 1 - toe * toe)) * 0.94 + 0.06 : 1)
    return [W / 2 + radius + q, leg + radius - w * t]
  }
  const cuff = Math.round((W * 0.36) / pitch), toeRow = rows - Math.round((foot * 0.36) / pitch)
  const heelRow = (leg + bend / 2) / pitch, heelHalf = (bend / pitch) * 0.62
  const colour = (r: number, c: number) => {
    if (r < cuff || r > toeRow) return print.heel
    const d = Math.abs(r - heelRow) / heelHalf
    if (d < 1 && c > cols * (0.5 + 0.5 * d * d)) return print.heel
    return print.yarns[print.chart(r - cuff, c)] ?? print.yarns[0]
  }
  ctx.beginPath()
  for (let r = 0; r <= rows; r++) ctx.lineTo(...at(r, 0.15))
  for (let r = rows; r >= 0; r--) ctx.lineTo(...at(r, cols - 0.15))
  ctx.closePath()
  ctx.fillStyle = shade(print.yarns[0], -0.34)
  ctx.fill()
  ctx.clip()
  stitches(ctx, rows, cols, at, colour, tube(cols), cuff)
}

const BAND: Record<Exclude<Garment, 'sock'>, number> = { boxer: 0.13, brief: 0.15, tee: 0 }
const OUTLINE: Record<'boxer' | 'tee', Point[]> = {
  boxer: [[0, 0], [1, 0], [1, 1], [0.56, 1], [0.5, 0.66], [0.44, 1], [0, 1]],
  tee: [[0.3, 0], [0.36, 0.09], [0.5, 0.125], [0.64, 0.09], [0.7, 0], [1, 0.2], [0.86, 0.38], [0.78, 0.33], [0.78, 1], [0.22, 1], [0.22, 0.33], [0.14, 0.38], [0, 0.2]],
}

/** Underwear and T-shirts: one flat piece of jersey cut to shape, with a waistband that carries the name. */
export function drawJersey(canvas: HTMLCanvasElement, garment: Exclude<Garment, 'sock'>, print: Print, width: number) {
  const w = width - 4, h = w / ASPECT[garment], ctx = prepare(canvas, width, h + 4)
  if (!ctx) return
  ctx.translate(2, 2)
  const cols = Math.round(w / 4.6), size = w / cols, pitch = size * 0.92, rows = Math.ceil(h / pitch) + 1
  ctx.beginPath()
  if (garment === 'brief') {
    ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w * 0.985, h * 0.3)
    ctx.quadraticCurveTo(w * 0.7, h * 0.42, w * 0.64, h); ctx.lineTo(w * 0.36, h)
    ctx.quadraticCurveTo(w * 0.3, h * 0.42, w * 0.015, h * 0.3)
  } else OUTLINE[garment].forEach(([x, y]) => ctx.lineTo(x * w, y * h))
  ctx.closePath()
  ctx.save()
  ctx.clip()
  ctx.fillStyle = shade(print.yarns[0], -0.3)
  ctx.fillRect(0, 0, w, h)
  const band = Math.round((h * BAND[garment]) / pitch), word = bandChart('BONETERA ')
  stitches(ctx, rows, cols, (r, c) => [c * size, r * pitch],
    (r, c) => r < band ? (band > 6 && word(r - ((band - 7) >> 1), c) ? '#ffffff' : print.heel) : print.yarns[print.chart(r - band, c)] ?? print.yarns[0],
    (c) => tube(cols)(c) * 0.93)
  const folds = ctx.createLinearGradient(0, 0, w, 0)
  for (const [stop, dark] of [[0, 0.16], [0.18, 0], [0.42, 0.1], [0.5, 0.02], [0.62, 0.12], [0.84, 0], [1, 0.18]]) folds.addColorStop(stop, `rgba(30,8,50,${dark})`)
  ctx.fillStyle = folds
  ctx.fillRect(0, h * BAND[garment], w, h)
  ctx.strokeStyle = 'rgba(30,8,50,.28)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  if (garment === 'boxer') { ctx.moveTo(w * 0.5, h * 0.13); ctx.lineTo(w * 0.5, h * 0.66); ctx.moveTo(0, h * 0.95); ctx.lineTo(w * 0.45, h * 0.95); ctx.moveTo(w * 0.55, h * 0.95); ctx.lineTo(w, h * 0.95) }
  if (garment === 'brief') { ctx.moveTo(w * 0.42, h * 0.15); ctx.quadraticCurveTo(w * 0.4, h * 0.6, w * 0.5, h * 0.97); ctx.moveTo(w * 0.58, h * 0.15); ctx.quadraticCurveTo(w * 0.6, h * 0.6, w * 0.5, h * 0.97) }
  if (garment === 'tee') { ctx.moveTo(w * 0.22, h * 0.97); ctx.lineTo(w * 0.78, h * 0.97) }
  ctx.stroke()
  ctx.restore()
}

export function drawGarment(canvas: HTMLCanvasElement, garment: Garment, print: Print, width: number, cols?: number) {
  if (garment === 'sock') drawSock(canvas, print, width, cols)
  else drawJersey(canvas, garment, print, width)
}
