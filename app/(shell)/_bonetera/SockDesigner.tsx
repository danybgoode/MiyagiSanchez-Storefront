'use client'

import { useEffect, useRef, useState } from 'react'
import { drawSock } from '@/lib/bonetera/knit'
import { ASPECT, DEFAULT_DESIGN, DESIGN_PRINTS, MAX_NAME, PRINTS, YARNS, decodeDesign, designPrint, encodeDesign, type Design } from '@/lib/bonetera/prints'
import styles from './bonetera.module.css'

const COLS = 28
type Part = 'base' | 'draw' | 'heel'

export default function SockDesigner({ copy, yarnNames }: { copy: Record<string, string>; yarnNames: string[] }) {
  const t = (key: string) => copy[`bonetera.${key}`]
  const canvas = useRef<HTMLCanvasElement>(null)
  const [design, setDesign] = useState<Design>(DEFAULT_DESIGN)
  const [part, setPart] = useState<Part>('base')
  const [said, setSaid] = useState('')
  const change = (patch: Partial<Design>) => { setDesign({ ...design, ...patch }); setSaid('') }

  // The design lives in the link's #fragment, which only the browser can read.
  useEffect(() => {
    const read = () => { if (window.location.hash) setDesign(decodeDesign(window.location.hash)) }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  useEffect(() => { if (canvas.current) drawSock(canvas.current, designPrint(design, COLS), canvas.current.clientWidth, COLS) }, [design])

  async function share() {
    const url = `${window.location.origin}${window.location.pathname}${encodeDesign(design)}`
    window.history.replaceState(null, '', url)
    try {
      if (navigator.share) await navigator.share({ title: t('shareTitle'), url })
      else { await navigator.clipboard.writeText(url); setSaid(t('copied')) }
    } catch (error) {
      // Closing the share sheet is a choice, not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) setSaid(t('copyFailed'))
    }
  }

  const parts: Array<[Part, string]> = [['base', t('partBase')], ['draw', t('partDraw')], ['heel', t('partHeel')]]
  return (
    <section className={styles.lab}>
      <div className={styles.show}><canvas ref={canvas} role="img" aria-label={t('yourSock')} style={{ aspectRatio: ASPECT.sock }} /></div>
      <div className={styles.controls}>
        <h1>{t('designTitle')}</h1>
        <fieldset>
          <legend>{t('print')}</legend>
          <div className={styles.options}>
            {DESIGN_PRINTS.map((id) => (
              <button key={id} type="button" aria-pressed={design.print === id} onClick={() => change({ print: id })}>{id === 'nombre' ? t('nameOption') : id === 'liso' ? t('plainOption') : PRINTS[id].name}</button>
            ))}
          </div>
        </fieldset>
        {design.print === 'nombre' && (
          <label>{t('nameLabel')}<input value={design.text} maxLength={MAX_NAME} autoComplete="off" onChange={(e) => change({ text: e.target.value })} /></label>
        )}
        <fieldset>
          <legend>{t('yarnFor')}</legend>
          <div className={styles.parts}>
            {parts.map(([id, name]) => <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)}>{name}</button>)}
          </div>
          <div className={styles.yarns}>
            {YARNS.map((colour, i) => <button key={colour} type="button" style={{ '--yarn': colour } as React.CSSProperties} aria-label={yarnNames[i]} aria-pressed={design[part] === colour} onClick={() => change({ [part]: colour })} />)}
          </div>
        </fieldset>
        <button type="button" className={styles.go} onClick={share}>{t('share')}</button>
        <p role="status">{said || t('orderSoon')}</p>
      </div>
    </section>
  )
}
