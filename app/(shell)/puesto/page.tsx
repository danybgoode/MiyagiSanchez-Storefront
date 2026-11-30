import type { Metadata } from 'next'
import { auth } from '@clerk/nextjs/server'
import { presetFor, readMode } from '@/lib/puesto'
import { CATEGORIES } from '@/lib/types'
import PuestoFlow from './_components/PuestoFlow'

/**
 * `/puesto` — where the «Se vende» ads land (epic puesto-tier, screens 2–5).
 *
 * The link carries the card that was tapped (`?card=f-sigue`, plus the ad's UTMs), and the page continues that sign:
 * the same cartulina on top, one button, «Tómale foto». The photo becomes a listing (the existing signed-out photo
 * intake), the visitor signs up only at «Publicar», the Puesto opens itself, and the share screen follows.
 *
 * Per request: the photo intake needs `TURNSTILE_SITE_KEY` at RUNTIME, and the card comes from `searchParams`.
 * `force-dynamic` also keeps Cloudflare from pinning HTML whose chunks the next deploy deletes (LEARNINGS).
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: { absolute: 'Abre tu Puesto con una foto · Miyagi Sánchez' },
  description: 'Tómale foto a lo que vendes y el anuncio se escribe solo. Vende, renta o toma pedidos desde un solo lugar y cobra con tarjeta, transferencia o efectivo. Gratis.',
  alternates: { canonical: 'https://miyagisanchez.com/puesto' },
  openGraph: {
    type: 'website',
    locale: 'es_MX',
    url: 'https://miyagisanchez.com/puesto',
    siteName: 'Miyagi Sánchez',
    title: 'Abre tu Puesto con una foto',
    description: 'Vende, renta o toma pedidos desde un solo lugar. Gratis.',
  },
}

export default async function PuestoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams
  const one = (k: string) => (Array.isArray(q[k]) ? q[k]![0] : q[k]) as string | undefined
  const { id, preset } = presetFor(one('card'))
  const { userId } = await auth()
  return (
    <PuestoFlow
      cardId={id}
      preset={preset}
      modeOverride={readMode(one('modo'))}
      siteKey={process.env.TURNSTILE_SITE_KEY || null}
      signedIn={!!userId}
      resume={one('resume') === '1'}
      categories={CATEGORIES.filter((c) => !['cursos', 'comunidad', 'negocios', 'inmuebles'].includes(c.key)).map((c) => ({ key: c.key, label: c.label }))}
    />
  )
}
