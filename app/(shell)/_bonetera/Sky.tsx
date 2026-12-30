'use client'

import { useEffect, useState, type ReactNode } from 'react'
import styles from './bonetera.module.css'

const TIMES = ['day', 'dusk', 'night'] as const

/** The sky keeps Mexico City time. It starts as day (the saved page is the same for everyone) and turns on arrival. */
export default function Sky({ label, timeZone, children }: { label: string; timeZone: string; children: ReactNode }) {
  const [time, setTime] = useState(0)
  useEffect(() => {
    const hour = Number(new Intl.DateTimeFormat('en', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(new Date()))
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock is only known in the browser
    setTime(hour < 6 || hour >= 19 ? 2 : hour >= 17 ? 1 : 0)
  }, [timeZone])
  return (
    <section className={`${styles.sky} ${styles[TIMES[time]]}`}>
      <button type="button" className={styles.sun} aria-label={label} onClick={() => setTime((time + 1) % 3)} />
      {children}
    </section>
  )
}
