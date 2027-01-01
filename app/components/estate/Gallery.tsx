'use client'
import { useRef, useState } from 'react'
import { photoSrc } from './parts'
import type { Photo } from '@/lib/estate/property'

type Words = { all: string; close: string; next: string; prev: string; alt: string }
/** The server sends the opening mosaic; this adds only the full-screen viewer, in the browser's own dialog. */
export default function Gallery({ photos, words, children }: { photos: Photo[]; words: Words; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [at, setAt] = useState(0)
  const go = (n: number) => setAt((i) => (i + n + photos.length) % photos.length)
  const open = (e: React.MouseEvent) => {
    const i = Number((e.target as HTMLElement).closest<HTMLElement>('[data-photo]')?.dataset.photo ?? 0)
    setAt(i); dialog.current?.showModal()
  }
  const touch = useRef(0)
  return (
    <div className="es-gallery">
      <button type="button" className={`es-mosaic es-mosaic--${Math.min(photos.length, 5)}`} onClick={open} aria-label={words.all}>{children}</button>
      <button type="button" className="es-gallery__all" onClick={open}>{words.all}</button>
      <dialog ref={dialog} className="es-viewer" aria-label={words.all}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1) }}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX }} onTouchEnd={(e) => { const d = e.changedTouches[0].clientX - touch.current; if (Math.abs(d) > 45) go(d < 0 ? 1 : -1) }}>
        {photos[at] && (
          // eslint-disable-next-line @next/next/no-img-element -- sized by photoSrc
          <img src={photoSrc(photos[at].url, 1920)} alt={photos[at].alt || `${words.alt} ${at + 1}`} />
        )}
        <div className="es-viewer__bar">
          <span aria-live="polite">{at + 1} / {photos.length}</span>
          <button type="button" onClick={() => go(-1)}>{words.prev}</button>
          <button type="button" onClick={() => go(1)}>{words.next}</button>
          <button type="button" onClick={() => dialog.current?.close()}>{words.close}</button>
        </div>
      </dialog>
    </div>
  )
}
