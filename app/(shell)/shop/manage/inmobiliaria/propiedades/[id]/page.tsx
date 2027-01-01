import { notFound } from 'next/navigation'
import Link from 'next/link'
import { KINDS, AMENITIES, OWNERSHIP, FURNISHED } from '@/lib/estate/catalog'
import { EMPTY_PROPERTY, missingToPublish } from '@/lib/estate/property'
import { findProperty, originOf } from '@/lib/estate/store'
import { estateHref } from '@/lib/estate/address'
import { requireEstate } from '../../_components/server'
import Editor from './Editor'

export const metadata = { title: { absolute: 'Propiedad — Tu inmobiliaria' } }
export const dynamic = 'force-dynamic'

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { site, lang } = await requireEstate(`/propiedades/${id}`)
  const row = id === 'nueva' ? null : await findProperty(site, id)
  if (!row && id !== 'nueva') notFound()
  const words = (table: Record<string, Record<'es' | 'en', string>>) => Object.entries(table).map(([k, v]) => [k, v[lang]] as const)
  return (
    <div className="grid max-w-3xl gap-5">
      <Link href="/shop/manage/inmobiliaria/propiedades" className="text-sm no-underline text-[var(--fg-muted)]">← Propiedades</Link>
      <h1 className="text-2xl font-bold leading-tight break-words">{row ? row.data.title.es || 'Sin título' : 'Nueva propiedad'}</h1>
      <Editor
        key={row?.id ?? 'nueva'}
        property={row && { id: row.id, ref: row.ref, status: row.status, example: row.is_example, featured: row.featured, photos: row.photos, ml: row.channels.mercado_libre ?? null }}
        data={{ ...EMPTY_PROPERTY, ...row?.data }}
        missing={row ? missingToPublish(row.data, row.photos) : []}
        url={row && ['published', 'reserved', 'sold'].includes(row.status) ? `${originOf(site)}${estateHref('es', 'properties', row.slug)}` : null}
        areas={site.settings.areas.map((a) => ({ key: a.key, name: a.name, lat: a.lat, lng: a.lng }))}
        kinds={Object.entries(KINDS).map(([k, v]) => ({ key: k, name: v.one[lang], rooms: v.rooms, built: v.built, land: v.land }))}
        words={{ amenities: words(AMENITIES as never), ownership: words(OWNERSHIP), furnished: words(FURNISHED) }}
      />
    </div>
  )
}
