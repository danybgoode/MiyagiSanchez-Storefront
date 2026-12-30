/* eslint-disable @next/next/no-img-element -- ready-made 25 KB files with a long cache; an optimiser hop would only slow them. */
import { ASPECT, type Garment as Kind, type PrintId } from '@/lib/bonetera/prints'
import styles from './bonetera.module.css'

/** One garment from `scripts/bonetera-garments.mjs`: plain images, so the clothesline is full before any code runs. */
export default function Garment({ kind, print, first = false }: { kind: Kind; print: PrintId; first?: boolean }) {
  const width = kind === 'sock' ? 176 : 184
  return <img className={styles.garment} src={`/bonetera/${kind}-${print}.webp`} alt="" width={width} height={Math.round(width / ASPECT[kind])} loading={first ? 'eager' : 'lazy'} decoding="async" />
}
