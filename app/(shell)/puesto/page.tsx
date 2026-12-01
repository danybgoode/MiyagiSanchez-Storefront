import type { Metadata } from 'next'
import Link from 'next/link'
import { auth } from '@clerk/nextjs/server'
import { CATEGORIES } from '@/lib/types'
import PuestoAdFlow from './_components/PuestoAdFlow'
import { examplesFor, presetFor, PUESTO_LISTING_CAP } from '@/lib/puesto'
import Cartulina from './_components/Cartulina'
import { PUESTO_SHARE_IMAGE, shareMetadata } from '@/lib/share-metadata'

/**
 * `/puesto` — where the «Se vende» ads land (epic puesto-tier v2, 2026-11-30).
 *
 * The link carries the card that was tapped (`?card=f-sigue`, plus the ad's UTMs). The page shows that same
 * cartulina, then `PuestoAdFlow` (v3, after Daniel's phone walkthrough): one sentence or one photo → the AD as buyers
 * will see it → «Publicar mi anuncio», which is the sign-up → published → the share screen. The ads promise one thing
 * published, so the landing previews an ad, not a whole shop (the builder's full-shop preview stays on `/`).
 *
 * Per request: the describe box needs `TURNSTILE_SITE_KEY` at RUNTIME, and the card comes from `searchParams`.
 * `force-dynamic` also keeps Cloudflare from pinning HTML whose chunks the next deploy deletes (LEARNINGS).
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: { absolute: 'Abre tu Puesto gratis · Miyagi Sánchez' },
  description: 'Cuéntanos qué vendes, rentas o haces sobre pedido y tu Puesto se arma solo. Cobra con tarjeta, transferencia o efectivo. Gratis, hasta 15 cosas.',
  alternates: { canonical: 'https://miyagisanchez.com/puesto' },
  // The page the whole «Se vende» campaign links to: its share card must carry the cartulinas, not a bare text card.
  ...shareMetadata({
    title: 'Abre tu Puesto gratis',
    description: 'Una frase o una foto, y tu Puesto se arma solo.',
    url: 'https://miyagisanchez.com/puesto',
    fallback: PUESTO_SHARE_IMAGE,
  }),
}

export default async function PuestoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams
  const card = Array.isArray(q.card) ? q.card[0] : q.card
  const { id, preset } = presetFor(card)
  const { userId } = await auth()
  const resume = (Array.isArray(q.resume) ? q.resume[0] : q.resume) === '1'
  return (
    <main style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: 'var(--s-5, 20px) var(--s-4, 16px) var(--s-8, 48px)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--s-5, 20px)' }}>
      <PuestoAdFlow
        cardId={id}
        siteKey={process.env.TURNSTILE_SITE_KEY || null}
        signedIn={!!userId}
        resume={resume}
        examples={examplesFor(preset)}
        categories={CATEGORIES.filter((c) => !['cursos', 'comunidad', 'negocios', 'inmuebles'].includes(c.key)).map((c) => ({ key: c.key, label: c.label }))}
        intro={<>
          <Cartulina id={id} preset={preset} />
          <h1 className="t-h1" style={{ margin: 0, textAlign: 'center', textWrap: 'balance' }}>Abre tu Puesto gratis</h1>
        </>}
        outro={<>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {preset.ticks.map((t) => (
              <li key={t} className="flex gap-2 items-start"><i className="iconoir-check" aria-hidden="true" style={{ color: 'var(--color-success)' }} />{t}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 justify-center">
            <span className="chip">Gratis</span><span className="chip">Hasta {PUESTO_LISTING_CAP} cosas</span><span className="chip">0% comisión</span>
          </div>
          <p className="t-small" style={{ textAlign: 'center', margin: 0 }}><Link href="/shop/manage">Ya tengo Puesto</Link></p>
        </>}
      />
    </main>
  )
}
