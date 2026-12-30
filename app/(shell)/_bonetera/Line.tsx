/* eslint-disable @next/next/no-img-element -- product photos go through our own /api/img, like every other card. */
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { PRINTS, type Garment as Kind, type PrintId } from '@/lib/bonetera/prints'
import { thumbSrc } from '@/lib/photo'
import Garment from './Garment'
import styles from './bonetera.module.css'

export interface Hanging {
  key: string
  name: string
  note: string
  /** Absent for something that cannot be opened yet. */
  href?: string
  drawing: { garment: Kind; print: PrintId } | null
  photo?: string | null
}

const SAG = 58
/** Height of the rope at `u` (0–1 along it): the pegs and the drawn rope share this one curve. */
const ropeAt = (u: number) => SAG * 4 * u * (1 - u)
const ROPE = Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${i * 2.5} ${(22 + ropeAt(i / 40)).toFixed(1)}`).join('')

export default function Line({ items, label }: { items: Hanging[]; label: string }) {
  return (
    <div className={styles.line} role="region" aria-label={label} tabIndex={0}>
      {/* As wide as every garment together, so the rope is swiped along with what hangs on it. */}
      <div>
      <ul>
        {items.map((item, i) => {
          const sock = !item.drawing || item.drawing.garment === 'sock'
          const style = { '--drop': `${ropeAt((i + 0.5) / items.length).toFixed(0)}px`, '--beat': `${(2.4 + ((i * 0.37) % 1.3)).toFixed(2)}s`, '--late': `-${(i * 0.8).toFixed(1)}s` } as CSSProperties
          const inside = (
            <>
              {item.drawing ? <Garment kind={item.drawing.garment} print={item.drawing.print} first={i < 3} />
                : item.photo ? <img className={styles.photo} src={thumbSrc(item.photo)} alt="" loading={i < 4 ? 'eager' : 'lazy'} />
                : <Garment kind="sock" print="liso" first={i < 3} />}
              <span className={styles.tag}><b>{item.name}</b>{item.note}</span>
            </>
          )
          return (
            <li key={item.key} className={sock ? styles.sock : styles.wide} style={style}>
              {item.href ? <Link href={item.href} prefetch={false}>{inside}</Link> : <div>{inside}</div>}
            </li>
          )
        })}
      </ul>
      <svg viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true"><path d={ROPE} vectorEffect="non-scaling-stroke" /></svg>
      </div>
    </div>
  )
}

export const comingSoon = (ids: PrintId[], garment: Kind, note: string, href?: (id: PrintId) => string): Hanging[] =>
  ids.map((id) => ({ key: id, name: PRINTS[id].name, note, href: href?.(id), drawing: { garment, print: id } }))
