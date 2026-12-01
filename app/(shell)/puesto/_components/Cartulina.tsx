import { Anton, Caveat_Brush, Permanent_Marker } from 'next/font/google'
import type { CardPreset } from '@/lib/puesto'
import styles from './Cartulina.module.css'

/**
 * The ad's cartulina on the landing (epic puesto-tier v2), drawn with the campaign's own renderer ported to React:
 * marker lettering, the bracket in a second marker, the number with its red outline, rough scissor-cut edges, and a
 * stick, a clothespin or tape. The fonts load through `next/font` on this page only (self-hosted, no layout shift).
 *
 * Deterministic by card id (a seeded generator for the rough edge and the stick's angle), so the server and the
 * browser draw the same polygon and nothing mismatches on hydration.
 */

const marker = Permanent_Marker({ weight: '400', subsets: ['latin'], display: 'swap' })
const brush = Caveat_Brush({ weight: '400', subsets: ['latin'], display: 'swap' })
const anton = Anton({ weight: '400', subsets: ['latin'], display: 'swap' })

const MOUNT: Record<CardPreset['color'], 'palito' | 'pinza' | 'cinta'> = {
  amarillo: 'palito', verde: 'palito', rosa: 'pinza', naranja: 'pinza', rojo: 'cinta', blanco: 'cinta',
}

/** mulberry32 seeded from the card id: the same id always draws the same card. */
function rng(seed: string): () => number {
  let a = 0
  for (const c of seed) a = (Math.imul(a, 31) + c.charCodeAt(0)) | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A card cut with scissors: every edge wobbles a little, one corner is nicked. */
function roughClip(r: () => number, amt = 0.9): string {
  const p: Array<[number, number]> = []
  const s = 7
  for (let x = 0; x <= 100; x += s) p.push([x, r() * amt])
  for (let y = s; y <= 100; y += s) p.push([100 - r() * amt, y])
  for (let x = 100 - s; x >= 0; x -= s) p.push([x, 100 - r() * amt])
  for (let y = 100 - s; y > 0; y -= s) p.push([r() * amt, y])
  if (Math.floor(r() * 4) === 0) { const cut = 2 + r() * 3; p[0] = [cut, cut * 0.6] }
  return `polygon(${p.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(',')})`
}

export default function Cartulina({ id, preset }: { id: string; preset: CardPreset }) {
  const r = rng(id)
  const mount = MOUNT[preset.color]
  const L = preset.t1.length
  const t1Size = L <= 10 ? 10.6 : L <= 18 ? 9.4 : L <= 28 ? 8.2 : L <= 36 ? 7.3 : 6.6
  const big = preset.big ?? ''
  const bigSize = Math.min(36, (preset.unit ? 40 : 64) / (Math.max(1, big.length) * 0.52))
  const accent = /[áéíóúÁÉÍÓÚ]/.test(big)
  const rot = (r() * 4 - 2).toFixed(2)
  const sx = (34 + r() * 20).toFixed(1)
  const sr = (6 + r() * 10).toFixed(1)
  const clip = roughClip(r)
  const label = [preset.t1, preset.t2, [preset.big, preset.unit].filter(Boolean).join(' ')].filter(Boolean).join(' — ')

  return (
    <figure className={styles.scene} aria-label={label} style={{ margin: 0 }}>
      <div className={styles.photo} aria-hidden="true" />
      {mount === 'pinza' ? (
        <svg className={styles.string} viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M-2 2 Q50 15 102 3" /></svg>
      ) : null}
      <div
        className={`${styles.mount} ${mount === 'pinza' ? styles.mountPinza : ''}`}
        style={{ ['--rot' as string]: `${rot}deg`, ['--sx' as string]: `${sx}%`, ['--sr' as string]: `${sr}deg` }}
        aria-hidden="true"
      >
        {mount === 'palito' ? <div className={styles.stick} /> : null}
        <div className={`${styles.cart} ${styles[preset.color]}`} style={{ clipPath: clip }}>
          <div className={`${styles.mk} ${styles.t1} ${marker.className}`} style={{ fontSize: `${t1Size}cqw` }}>{preset.t1}</div>
          {preset.t2 ? <div className={`${styles.t2} ${brush.className}`}>{preset.t2}</div> : null}
          {big ? (
            <div className={styles.row}>
              <span className={`${styles.big} ${anton.className}`} style={{ fontSize: `${bigSize.toFixed(1)}cqw`, marginTop: accent ? '0.16em' : undefined }}>
                <span className={styles.bigOutline}>{big}</span>
                <span className={styles.bigFill}>{big}</span>
              </span>
              {preset.unit ? <span className={`${styles.mk} ${styles.unit} ${marker.className}`}>{preset.unit}</span> : null}
            </div>
          ) : null}
          <div className={styles.rule} />
          <div className={`${styles.foot} ${marker.className}`}>miyagisanchez.com</div>
        </div>
        {mount === 'palito' ? <i className={styles.staple} /> : null}
        {mount === 'pinza' ? <i className={styles.pin} /> : null}
        {mount === 'cinta' ? <><i className={`${styles.tape} ${styles.tapeL}`} /><i className={`${styles.tape} ${styles.tapeR}`} /></> : null}
      </div>
    </figure>
  )
}
