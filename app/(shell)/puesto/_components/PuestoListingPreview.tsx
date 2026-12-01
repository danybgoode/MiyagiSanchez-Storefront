'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { RatePeriod } from '@/lib/puesto'
import { MODE_LABEL, priceReady, titleReady, type PuestoAd } from './ad'
import s from './PuestoPreview.module.css'

/**
 * /puesto v4 (Daniel 2026-11-30, prototype approved): «Así se verá tu anuncio» IS the listing page — the same
 * photo, breadcrumb, title, «Nuevo · Ahora mismo», price, «Descripción» and seller card a buyer opens at
 * `/mx/l/<id>` (`app/(shell)/l/[id]/ListingRenderer.tsx`), with every field the AD has editable where it sits.
 *
 * It mirrors the PDP's markup and sizes rather than importing `ListingRenderer`, which is a server component bound to
 * a live product. The publish button sits in a sticky bar, where «Comprar» sits on a real listing.
 */

const MODES = ['vender', 'rentar', 'pedido'] as const

/** A textarea that grows with its text, so an edited title or description never scrolls inside itself. */
function GrowingText({ value, onChange, className, ...rest }: {
  value: string
  onChange: (v: string) => void
  className: string
  id: string
  maxLength: number
  'aria-label': string
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return (
    <span className={s.field}>
      <textarea ref={ref} rows={1} className={`${s.edit} ${className}`} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
      <i className={`iconoir-edit-pencil ${s.pen}`} aria-hidden="true" />
    </span>
  )
}

export default function PuestoListingPreview({ ad, edit, categories, busy, signedIn, publishBar, children }: {
  ad: PuestoAd
  edit: (patch: Partial<PuestoAd>) => void
  categories: Array<{ key: string; label: string }>
  /** Publishing: the page goes inert (the bar's own Button shows the pending dot). */
  busy: boolean
  /** Signed out, the seller card says their name arrives with the account; signed in, it is already their Puesto. */
  signedIn: boolean
  /** The sticky publish bar — the flow owns the button, the errors and the sign-up. */
  publishBar: ReactNode
  /** Between the page and the bar: what signing up gets them. */
  children?: ReactNode
}) {
  const priceWidth = `${Math.max(4, (ad.price || '0').length + 1.5)}ch`
  return (
    <section className="grid gap-3" aria-labelledby="puesto-preview-title">
      <h2 id="puesto-preview-title" className="sr-only">Así se verá tu anuncio</h2>
      <div className={s.banner}>
        <i className="iconoir-eye" aria-hidden="true" />
        <span><b>Vista previa.</b> Así lo verán tus compradores. Toca cualquier texto para cambiarlo.</span>
      </div>

      <article className={`${s.page} ${busy ? s.busy : ''} fade-in`} aria-busy={busy || undefined}>
        <div className={s.gallery}>
          {ad.imageUrl
            // eslint-disable-next-line @next/next/no-img-element -- the visitor's own photo, already on our bucket
            ? <img src={ad.imageUrl} alt={ad.title} />
            : (
              <div className={s.empty}>
                <i className="iconoir-media-image-plus" aria-hidden="true" style={{ fontSize: 34 }} />
                <span className="t-small" style={{ color: 'var(--fg-muted)' }}>Agrega una foto después de publicar. Se vende más rápido.</span>
              </div>
            )}
          <span className={s.glass} aria-hidden="true"><i className="iconoir-eye" style={{ fontSize: 12 }} />0</span>
        </div>

        <div className={s.body}>
          <nav className={s.crumbs} aria-label="Categoría">
            <span>Inicio</span><span aria-hidden="true">›</span><span>Anuncios</span><span aria-hidden="true">›</span>
            <select className={s.crumbSelect} aria-label="Categoría" value={ad.category} onChange={(e) => edit({ category: e.target.value })}>
              {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </nav>

          <GrowingText id="puesto-title" aria-label="Título" className={s.title} maxLength={100} value={ad.title} onChange={(v) => edit({ title: v.replace(/\n/g, ' ') })} />
          {!titleReady(ad) ? <p className={s.hint}><i className="iconoir-info-circle" aria-hidden="true" style={{ fontSize: 14 }} />El título necesita al menos 5 letras</p> : null}

          <div className={s.meta}>
            <span className={s.newPill}>Nuevo</span>
            <span style={{ fontSize: 12, color: 'var(--fg-subtle)' }}>Ahora mismo</span>
          </div>

          <div className={s.modes} role="group" aria-label="¿Lo vendes, lo rentas o es sobre pedido?">
            {MODES.map((m) => (
              <button key={m} type="button" className={`chip${ad.mode === m ? ' is-selected' : ''}`} aria-pressed={ad.mode === m} onClick={() => edit({ mode: m })}>{MODE_LABEL[m]}</button>
            ))}
          </div>

          {ad.mode === 'rentar' ? (
            <div className={s.frame}>
              <i className="iconoir-calendar" aria-hidden="true" style={{ color: 'var(--accent)' }} />
              <div><b>En renta</b><span>Quien la rente elige las fechas y ve el total.</span></div>
            </div>
          ) : ad.mode === 'pedido' ? (
            <div className={s.frame}>
              <i className="iconoir-clock" aria-hidden="true" style={{ color: 'var(--accent)' }} />
              <div><b>Sobre pedido</b><span>Te piden y tú lo preparas.</span></div>
            </div>
          ) : null}

          <div className={s.priceRow}>
            {ad.mode === 'pedido' ? <span className={s.from}>Desde</span> : null}
            <span className={s.cur} aria-hidden="true">$</span>
            <input
              className={s.price}
              aria-label="Precio"
              inputMode="decimal"
              placeholder="0"
              value={ad.price}
              style={{ width: priceWidth }}
              onChange={(e) => edit({ price: e.target.value.replace(/[^\d.]/g, '') })}
            />
            {ad.mode === 'rentar' ? (
              <select className="input" aria-label="Por" value={ad.ratePeriod} onChange={(e) => edit({ ratePeriod: e.target.value as RatePeriod })}>
                <option value="dia">por día</option><option value="semana">por semana</option><option value="mes">por mes</option>
              </select>
            ) : null}
          </div>
          {!priceReady(ad) ? <p className={s.hint}><i className="iconoir-info-circle" aria-hidden="true" style={{ fontSize: 14 }} />Ponle precio para publicar</p> : null}

          <h3 className={s.sectionH}>Descripción <small>{ad.description.length}/2000</small></h3>
          <GrowingText id="puesto-description" aria-label="Descripción" className={s.desc} maxLength={2000} value={ad.description} onChange={(v) => edit({ description: v })} />

          <div className={s.seller}>
            <div className={s.avatar}><i className="iconoir-shop" aria-hidden="true" /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Tu Puesto</p>
              <p style={{ margin: '1px 0 0', fontSize: 12, color: 'var(--fg-muted)' }}>{signedIn ? 'Con tu nombre, en Miyagi Sánchez' : 'Aquí sale tu nombre cuando crees tu cuenta'}</p>
            </div>
          </div>

          <div className={s.buyer} aria-hidden="true">
            <p className="t-caption" style={{ margin: 0, textAlign: 'center' }}>Lo que verá tu comprador</p>
            <div className={s.buyerRow}>
              <span className="btn btn-primary">{ad.mode === 'rentar' ? 'Ver fechas' : 'Comprar'}</span>
              <span className="btn btn-secondary">{ad.mode === 'vender' ? 'Hacer oferta' : 'Preguntar'}</span>
            </div>
          </div>
        </div>
      </article>

      {children}
      {publishBar}
    </section>
  )
}
