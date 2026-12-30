'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { pixelRatio, shade, stitches } from '@/lib/bonetera/knit'
import { PRINTS, type PrintId } from '@/lib/bonetera/prints'
import { chango } from './fonts'
import styles from './bonetera.module.css'

/** [ground, letters, trim, border print] for each time the machine knits the cloth again. */
const CLOTHS: Array<[string, string, string, PrintId]> = [
  ['#e3172c', '#fffaf0', '#ffc814', 'chile'], ['#1f63d1', '#ffc814', '#ff7fae', 'concha'], ['#ffc814', '#e3172c', '#1c1220', 'danzon'],
  ['#0f7a3d', '#ff9fc4', '#fffaf0', 'milpa'], ['#1c1220', '#22c1b5', '#ff5a36', 'vocho'],
]
const SHADOW: Record<string, string> = { '#e3172c': '#870f2a', '#1f63d1': '#1c3a85', '#ffc814': '#97721d', '#0f7a3d': '#134734', '#1c1220': '#1a0e24' }
const BORDER = 14

/** The shop's name as one piece of knitting. A machine carriage knits it row by row; touch it for other colours. */
export default function Fabric({ again }: { again: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), carriage = useRef<HTMLDivElement>(null), frame = useRef(0)
  const [cloth, setCloth] = useState(0)

  const knit = useCallback((which: number, slowly: boolean) => {
    const cv = canvas.current, ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    cancelAnimationFrame(frame.current)
    const width = cv.clientWidth, height = cv.clientHeight, wide = width > 720, ratio = pixelRatio()
    cv.width = width * ratio; cv.height = height * ratio
    const cols = Math.round(width / (wide ? 6.4 : 4.3)), size = width / cols, pitch = size * 0.9, rows = Math.ceil(height / pitch) + 1
    // The lettering: the name set in Chango at one pixel per stitch, then read back.
    const chart = document.createElement('canvas'); chart.width = cols; chart.height = rows
    const g = chart.getContext('2d', { willReadFrequently: true })
    if (!g) return
    const lines = wide ? ['bonetera', 'nacional'] : ['bone', 'tera', 'nacio', 'nal'], face = chango.style.fontFamily
    g.font = `100px ${face}`; g.textAlign = 'center'
    const type = Math.min((rows - BORDER * 2 - 16) / (lines.length * 0.96), ...lines.map((l) => (100 * (cols - 8)) / g.measureText(l).width))
    g.font = `${type}px ${face}`
    lines.forEach((l, i) => g.fillText(l, cols / 2, (rows - type * 0.93 * lines.length) / 2 + type * (0.78 + i * 0.93)))
    const ink = g.getImageData(0, 0, cols, rows).data
    const letter = (r: number, c: number) => r >= 0 && c >= 0 && ink[(r * cols + c) * 4 + 3] > 120
    const [ground, letters, trim, print] = CLOTHS[which], border = PRINTS[print].chart
    const colour = (r: number, c: number) => {
      if (letter(r, c)) return letters
      if (letter(r - 1, c - 1)) return SHADOW[ground]
      const b = r < BORDER ? r : r - (rows - BORDER - 1)
      if (b < 0 || b >= BORDER) return ground
      if (b === 0 || b === BORDER - 1) return trim
      const mark = border(b - 1, c)
      return mark ? (mark === 1 ? letters : trim) : ground
    }
    const band = (from: number, to: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.fillStyle = shade(ground, -0.3)
      ctx.fillRect(0, from * pitch, width, (to - from) * pitch + 1)
      stitches(ctx, to - from, cols, (r, c) => [c * size, (r + from) * pitch], (r, c) => colour(r + from, c), () => 0)
    }
    const bar = carriage.current
    if (!slowly) { if (bar) bar.hidden = true; band(0, rows); return }
    let row = 0
    const step = () => {
      const next = Math.min(rows, row + 4)
      band(row, next)
      row = next
      if (bar) {
        bar.hidden = row >= rows
        bar.style.transform = `translateY(${row * pitch}px)`
        const slider = bar.firstElementChild as HTMLElement | null
        if (slider) slider.style.left = `${50 + 42 * Math.sin(row / 7)}%`
      }
      if (row < rows) frame.current = requestAnimationFrame(step)
    }
    step()
  }, [])

  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = window.innerWidth, off = false
    void document.fonts.load(`40px ${chango.style.fontFamily}`).catch(() => undefined).then(() => { if (!off) knit(cloth, !calm) })
    const resize = () => { if (window.innerWidth !== width) { width = window.innerWidth; knit(cloth, false) } }
    window.addEventListener('resize', resize)
    return () => { off = true; cancelAnimationFrame(frame.current); window.removeEventListener('resize', resize) }
  }, [cloth, knit])

  const next = () => setCloth((cloth + 1) % CLOTHS.length)
  return (
    <div className={styles.fabric} style={{ background: CLOTHS[cloth][0] }}>
      <canvas ref={canvas} aria-hidden="true" onClick={next} />
      <div ref={carriage} className={styles.carriage} hidden><i /></div>
      <button type="button" className={styles.chip} onClick={next}>{again}</button>
    </div>
  )
}
