'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { marketplaceText, whatsappShareUrl, PUESTO_LISTING_CAP } from '@/lib/puesto'
import { priceText, type PuestoAd } from './ad'
import s from './PuestoPreview.module.css'

/**
 * /puesto v4 — the done screen leads with THE AD (Daniel 2026-11-30): a card of it, «Ver mi anuncio» and «Ver mi
 * Puesto» side by side, then sharing. Everything shared — WhatsApp, «Copiar», the link field and the QR — is the
 * LISTING's own link, because the ad is about one thing and the buyer should land on it with its «Comprar»; the shop
 * keeps its own button. Copy feedback is a toast (the flow owns it), never a relabelled button.
 */

export type PublishedListing = { url: string; listingUrl: string | null; slug: string; opened: boolean; productId: string }

export default function PuestoDone({ ad, result, onCopy, onAnother }: {
  ad: PuestoAd
  result: PublishedListing
  onCopy: (value: string, message: string) => void
  onAnother: () => void
}) {
  // An older response (or a bad id) has no listing link: share the Puesto rather than nothing.
  const shareUrl = result.listingUrl ?? result.url
  const text = marketplaceText({ title: ad.title, price: Number(ad.price), mode: ad.mode, ratePeriod: ad.ratePeriod }, shareUrl)
  const shown = shareUrl.replace(/^https?:\/\//, '')
  const host = shown.split('/')[0]
  const path = shown.slice(host.length)

  return (
    <section className="grid gap-4 fade-in" aria-live="polite" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div className="grid gap-2" style={{ justifyItems: 'center', textAlign: 'center' }}>
        <div className={s.ok}><i className="iconoir-check" aria-hidden="true" style={{ fontSize: 28 }} /></div>
        <h2 className="t-h2" style={{ margin: 0 }}>¡Tu anuncio ya está publicado!</h2>
        <p className="t-small" style={{ margin: 0, color: 'var(--fg-muted)' }}>
          Ya aparece en Miyagi Sánchez{result.opened ? ' y tu Puesto está abierto' : ''}.
        </p>
      </div>

      <a className={`card-tile ${s.mini}`} href={shareUrl} aria-label={`Ver mi anuncio: ${ad.title}`}>
        <div className={s.thumb}>
          {ad.imageUrl
            // eslint-disable-next-line @next/next/no-img-element -- the seller's own photo, already on our bucket
            ? <img src={ad.imageUrl} alt="" />
            : <i className="iconoir-media-image" aria-hidden="true" style={{ fontSize: 26 }} />}
        </div>
        <div style={{ minWidth: 0 }}>
          <p className={s.clamp} style={{ margin: 0 }}>{ad.title}</p>
          <p style={{ margin: '4px 0 0', fontWeight: 700, fontSize: 17 }}>{priceText(ad)}</p>
          <span className={s.live}>En línea</span>
        </div>
      </a>
      <div className={s.pair}>
        <a className="btn btn-secondary" href={shareUrl}><i className="iconoir-eye" aria-hidden="true" /> Ver mi anuncio</a>
        <a className="btn btn-secondary" href={result.url}><i className="iconoir-shop" aria-hidden="true" /> Ver mi Puesto</a>
      </div>

      <section className="card-panel grid gap-3" style={{ padding: 16, gridTemplateColumns: 'minmax(0, 1fr)' }} aria-labelledby="puesto-share">
        <div>
          <h3 id="puesto-share" className="t-h4" style={{ margin: 0 }}>Compártelo y vende más rápido</h3>
          <p className="t-caption" style={{ margin: 0 }}>Donde ya vendes: tus grupos, tu estado, Marketplace.</p>
        </div>
        <a className={`btn btn-lg ${s.wa}`} href={whatsappShareUrl(text)} target="_blank" rel="noopener noreferrer">
          <i className="iconoir-chat-bubble" aria-hidden="true" /> Compartir en WhatsApp
        </a>
        <Button onClick={() => onCopy(text, 'Copiado: pégalo en Marketplace o en tus grupos')}>
          <i className="iconoir-copy" aria-hidden="true" /> Copiar texto para Marketplace
        </Button>
        <div>
          <p className="t-caption" style={{ margin: '0 0 6px' }}>Link de tu anuncio</p>
          <div className={s.linkbox}>
            <a className={s.url} href={shareUrl}><b>{host}</b>{path}</a>
            <Button size="sm" onClick={() => onCopy(shareUrl, 'Link copiado')}><i className="iconoir-copy" aria-hidden="true" style={{ fontSize: 14 }} /> Copiar</Button>
          </div>
        </div>
        <details className={s.qr}>
          <summary><i className="iconoir-qr-code" aria-hidden="true" style={{ fontSize: 16 }} /> Mostrar código QR</summary>
          {/* eslint-disable-next-line @next/next/no-img-element -- the listing's QR, generated per request for its seller */}
          <img src={`/api/sell/shop/qr?listing=${encodeURIComponent(result.productId)}`} alt="Código QR de tu anuncio" width={160} height={160} loading="lazy" />
          <p className="t-caption" style={{ margin: '6px 0 0', textAlign: 'center' }}>Imprímelo y pégalo junto a lo que vendes.</p>
        </details>
      </section>

      <nav className={`card-panel ${s.rows}`} aria-label="Qué sigue">
        <button type="button" onClick={onAnother}>
          <span className={s.rowIcon}><i className="iconoir-plus" aria-hidden="true" /></span>
          <span className={s.rowText}><b>Sube la siguiente</b><span>Hasta {PUESTO_LISTING_CAP} cosas gratis</span></span>
          <i className="iconoir-nav-arrow-right" aria-hidden="true" style={{ color: 'var(--fg-subtle)' }} />
        </button>
        {!ad.imageUrl ? (
          <Link href={`/sell/edit/${encodeURIComponent(result.productId)}`}>
            <span className={s.rowIcon}><i className="iconoir-camera" aria-hidden="true" /></span>
            <span className={s.rowText}><b>Agrega una foto</b><span>Los anuncios con foto se venden más</span></span>
            <i className="iconoir-nav-arrow-right" aria-hidden="true" style={{ color: 'var(--fg-subtle)' }} />
          </Link>
        ) : null}
        <Link href="/shop/manage/settings/pagos/wizard">
          <span className={s.rowIcon}><i className="iconoir-credit-card" aria-hidden="true" /></span>
          <span className={s.rowText}><b>Acepta tarjeta</b><span>En un par de minutos. El cobro con tarjeta tiene su tarifa; Miyagi Sánchez no te cobra comisión.</span></span>
          <i className="iconoir-nav-arrow-right" aria-hidden="true" style={{ color: 'var(--fg-subtle)' }} />
        </Link>
        <Link href="/shop/manage">
          <span className={s.rowIcon}><i className="iconoir-home-simple" aria-hidden="true" /></span>
          <span className={s.rowText}><b>Ir a mi Puesto</b><span>Edita, pausa o marca como vendido</span></span>
          <i className="iconoir-nav-arrow-right" aria-hidden="true" style={{ color: 'var(--fg-subtle)' }} />
        </Link>
      </nav>
    </section>
  )
}
