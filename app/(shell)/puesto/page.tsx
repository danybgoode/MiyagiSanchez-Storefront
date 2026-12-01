import type { Metadata } from 'next'
import Link from 'next/link'
import DescribeBox from '@/app/(shell)/mx/vende/_components/DescribeBox'
import { examplesFor, presetFor, PUESTO_LISTING_CAP } from '@/lib/puesto'
import Cartulina from './_components/Cartulina'

/**
 * `/puesto` — where the «Se vende» ads land (epic puesto-tier v2, 2026-11-30).
 *
 * The link carries the card that was tapped (`?card=f-sigue`, plus the ad's UTMs). The page shows that same
 * cartulina, then the shop builder's OWN describe box — the one on `/` — with example sentences for that kind of card
 * and a Puesto hint. From there everything is the builder as it already works in production: taking shape, the
 * preview with its examples, the keep (which opens a free Puesto instead of a shop with the trial), photos, payments,
 * «Publicar» and the share moment. v1's hand-built form is gone (Daniel: "why don't we use the prompt to shop?").
 *
 * Per request: the describe box needs `TURNSTILE_SITE_KEY` at RUNTIME, and the card comes from `searchParams`.
 * `force-dynamic` also keeps Cloudflare from pinning HTML whose chunks the next deploy deletes (LEARNINGS).
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: { absolute: 'Abre tu Puesto gratis · Miyagi Sánchez' },
  description: 'Cuéntanos qué vendes, rentas o haces sobre pedido y tu Puesto se arma solo. Cobra con tarjeta, transferencia o efectivo. Gratis, hasta 15 cosas.',
  alternates: { canonical: 'https://miyagisanchez.com/puesto' },
  openGraph: {
    type: 'website',
    locale: 'es_MX',
    url: 'https://miyagisanchez.com/puesto',
    siteName: 'Miyagi Sánchez',
    title: 'Abre tu Puesto gratis',
    description: 'Una frase o una foto, y tu Puesto se arma solo.',
  },
}

export default async function PuestoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams
  const card = Array.isArray(q.card) ? q.card[0] : q.card
  const { id, preset } = presetFor(card)
  return (
    <main style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: 'var(--s-5, 20px) var(--s-4, 16px) var(--s-8, 48px)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--s-5, 20px)' }}>
      <Cartulina id={id} preset={preset} />
      <h1 className="t-h1" style={{ margin: 0, textAlign: 'center', textWrap: 'balance' }}>Abre tu Puesto gratis</h1>
      <DescribeBox siteKey={process.env.TURNSTILE_SITE_KEY || null} manualHref="/sell" locale="es" marketHint="mx" examples={examplesFor(preset)} planHint="puesto" />
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {preset.ticks.map((t) => (
          <li key={t} className="flex gap-2 items-start"><i className="iconoir-check" aria-hidden="true" style={{ color: 'var(--color-success)' }} />{t}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 justify-center">
        <span className="chip">Gratis</span><span className="chip">Hasta {PUESTO_LISTING_CAP} cosas</span><span className="chip">0% comisión</span>
      </div>
      <p className="t-small" style={{ textAlign: 'center', margin: 0 }}><Link href="/shop/manage">Ya tengo Puesto</Link></p>
    </main>
  )
}
