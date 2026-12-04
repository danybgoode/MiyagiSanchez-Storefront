import { Courier_Prime, Permanent_Marker } from 'next/font/google'
import { posterHeadingSize, type BoardPoster } from '@/lib/booth'
import styles from './BoardFlyer.module.css'

/** The corkboard flyer from the post, redrawn on the landing so the two read as one thing. Decorative beyond its words. */
const marker = Permanent_Marker({ weight: '400', subsets: ['latin'], display: 'swap' })
const typewriter = Courier_Prime({ weight: '700', subsets: ['latin'], display: 'swap' })

const TABS = [0, 1, 2, 3, 4, 5, 6]
const TORN = new Set([1, 4])

export default function BoardFlyer({ poster }: { poster: BoardPoster }) {
  return (
    <figure className={styles.cork} role="img" aria-label={`${poster.heading}. ${poster.body.replace(/\n/g, ' ')}`}>
      <span className={styles.pin} aria-hidden="true" />
      <div className={styles.sheet} aria-hidden="true">
        <span className={styles.paper}>
          <span className={`${styles.heading} ${marker.className}`} style={{ fontSize: `${posterHeadingSize(poster.heading).toFixed(2)}cqw` }}>{poster.heading}</span>
          <span className={`${styles.body} ${typewriter.className}`}>{poster.body}</span>
        </span>
        <span className={`${styles.tabs} ${typewriter.className}`}>
          {TABS.map((n) => <span key={n} className={TORN.has(n) ? styles.torn : undefined}>{poster.tab}</span>)}
        </span>
      </div>
    </figure>
  )
}
