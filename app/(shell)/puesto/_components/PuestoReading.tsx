'use client'

import { useEffect, useState } from 'react'
import s from './PuestoPreview.module.css'

/**
 * /puesto v4 — while the intake writes the ad, the screen IS the listing page loading: the PDP's shape in `.skeleton`
 * blocks, so the ad fades into the place it was drawn (no layout jump), plus a short checklist of what is being
 * written. The checklist is paced on a timer, not on the server: the intake answers once, so the ticks say what it is
 * doing, never that a step finished. The last one stays «now» until the answer arrives.
 */

const STEPS = (photo: boolean) => [photo ? 'Revisando tu foto' : 'Leyendo lo que escribiste', 'Escribiendo el título', 'Buscando un precio justo', 'Eligiendo la categoría']
const TICK_MS = 900

export default function PuestoReading({ photo }: { photo: boolean }) {
  const steps = STEPS(photo)
  const [now, setNow] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setNow((n) => Math.min(n + 1, steps.length - 1)), TICK_MS)
    return () => clearInterval(t)
  }, [steps.length])

  return (
    <section className="grid gap-3" aria-busy="true">
      <div className={s.banner} role="status" aria-live="polite">
        <i className="iconoir-sparks" aria-hidden="true" />
        <span><b>Escribiendo tu anuncio…</b> Tarda unos segundos.</span>
      </div>
      <div className={s.page}>
        <div className="skeleton" style={{ aspectRatio: '1 / 1', borderRadius: 0 }} />
        <div className={s.body} style={{ display: 'grid', gap: 10 }}>
          <div className="skeleton" style={{ height: 12, width: '45%' }} />
          <div className="skeleton" style={{ height: 22, width: '92%' }} />
          <div className="skeleton" style={{ height: 22, width: '60%' }} />
          <div className="skeleton" style={{ height: 30, width: '40%', marginTop: 6 }} />
          <div className="card-panel" style={{ padding: '14px 16px', marginTop: 6 }}>
            <ul className={s.ticks}>
              {steps.map((t, i) => {
                const state = i < now ? 'done' : i === now ? 'now' : 'todo'
                return (
                  <li key={t} data-state={state}>
                    <i className={state === 'done' ? 'iconoir-check-circle' : 'iconoir-circle'} aria-hidden="true" />
                    {t}{state === 'now' ? '…' : ''}
                  </li>
                )
              })}
            </ul>
          </div>
          <div className="skeleton" style={{ height: 12, width: '100%', marginTop: 6 }} />
          <div className="skeleton" style={{ height: 12, width: '94%' }} />
          <div className="skeleton" style={{ height: 12, width: '70%' }} />
        </div>
      </div>
    </section>
  )
}
