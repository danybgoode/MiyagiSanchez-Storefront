/** The small pieces the agency's pages share. No hooks: the same card renders on the server and inside the filter. */
import { COAST, COAST_AREAS, coastPoint } from '@/lib/estate/coast'
import { KINDS, type Lang } from '@/lib/estate/catalog'
import type { Area } from '@/lib/estate/areas'
import { estateHref } from '@/lib/estate/address'
import { factsLine, money, type Photo, type PublicProperty } from '@/lib/estate/property'
import type { SiteCopy } from '@/lib/estate/copy'

const WIDTHS = [640, 1200, 1920] as const
/** Our own pictures are already cut to size on disk; hers are cut by the site's image service. */
export function photoSrc(url: string, width: (typeof WIDTHS)[number]): string {
  return url.startsWith('/estate/fotos/') ? `${url}-${width}.webp` : `/api/img?url=${encodeURIComponent(url)}&w=${width}&q=75&f=webp&v=2`
}

export function Picture({ photo, alt, sizes, eager, className }: { photo: Photo; alt: string; sizes: string; eager?: boolean; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- sized by hand above; next/image adds script and nothing else here
    <img className={className} src={photoSrc(photo.url, 1200)} srcSet={WIDTHS.map((w) => `${photoSrc(photo.url, w)} ${w}w`).join(', ')} sizes={sizes}
      alt={photo.alt || alt} width={1200} height={800} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding={eager ? 'sync' : 'async'} />
  )
}

export type CardProperty = Pick<PublicProperty, 'id' | 'slug' | 'title' | 'kind' | 'area' | 'neighborhood' | 'price_mxn' | 'price_usd' | 'bedrooms' | 'bathrooms' | 'half_bathrooms' | 'built_m2' | 'land_m2' | 'status' | 'is_example' | 'delivery'> & { photo: Photo | null }
export function toCard(p: PublicProperty): CardProperty {
  const { id, slug, title, kind, area, neighborhood, price_mxn, price_usd, bedrooms, bathrooms, half_bathrooms, built_m2, land_m2, status, is_example, delivery } = p
  return { id, slug, title, kind, area, neighborhood, price_mxn, price_usd, bedrooms, bathrooms, half_bathrooms, built_m2, land_m2, status, is_example, delivery, photo: p.photos[0] ?? null }
}

export const placeName = (p: Pick<PublicProperty, 'area' | 'neighborhood'>) => (p.neighborhood && p.neighborhood !== p.area.name ? `${p.neighborhood}, ${p.area.name}` : p.area.name)
export const areaHref = (lang: Lang, key: string) => `${estateHref(lang, 'properties')}?${lang === 'es' ? 'zona' : 'area'}=${key}`

export function Tags({ p, t }: { p: Pick<PublicProperty, 'status' | 'is_example' | 'delivery'>; t: SiteCopy }) {
  const tag = p.status === 'sold' ? t.card.sold : p.status === 'reserved' ? t.card.reserved : p.delivery === 'presale' ? t.card.presale : null
  return <span className="es-tags">{p.is_example && <span className="es-tag es-tag--plain">{t.card.example}</span>}{tag && <span className="es-tag">{tag}</span>}</span>
}

export function Card({ p, lang, t, eager, sizes = '(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 420px' }: { p: CardProperty; lang: Lang; t: SiteCopy; eager?: boolean; sizes?: string }) {
  const price = money(p)
  return (
    <article className={`es-card${p.status === 'sold' ? ' es-card--sold' : ''}`}>
      <div className="es-card__photo">{p.photo && <Picture photo={p.photo} alt={`${t.card.photo} ${p.title}`} sizes={sizes} eager={eager} />}<Tags p={p} t={t} /></div>
      <p className="es-card__place">{KINDS[p.kind].one[lang]} · {placeName(p)}</p>
      <h3 className="es-card__title"><a href={estateHref(lang, 'properties', p.slug)}>{p.title}</a></h3>
      <p className="es-card__price">{price.mxn}</p>
      <p className="es-card__facts">{factsLine(p, lang)}</p>
    </article>
  )
}

/**
 * The coast, drawn from the real one: the signature of an agency on this coast. Every place is a link to what is for sale there; `here` marks
 * one property instead. Labels sit over the sea, except on the islands, where the sea is on both sides.
 */
export function Coast({ lang, areas, counts, here, label }: { lang: Lang; areas: readonly Area[]; counts?: Record<string, number>; here?: { lat: number; lng: number } | null; label: string }) {
  const point = here ? coastPoint(here.lat, here.lng) : null
  const offset: Record<string, number> = { 'costa-mujeres': -12, 'isla-mujeres': -2, 'zona-hotelera': 8 }
  const west = ['costa-mujeres', 'cancun', 'puerto-aventuras']
  // The whole coast with its names, or (for one home) the stretch around it. The drawing runs past the box on every side,
  // so a tall, wide or square frame never shows where it ends.
  const box = point ? `${point.x - 270} ${point.y - 165} 540 330` : '10 0 530 610'
  const stops = COAST_AREAS.filter((z) => areas.some((a) => a.key === z.key))
  return (
    <svg className={`es-coast${here ? ' es-coast--one' : ''}`} viewBox={box} role={here ? 'img' : 'group'} aria-label={label} preserveAspectRatio={point ? 'xMidYMid slice' : 'xMidYMid meet'}>
      <path className="es-coast__beyond" d="M-3000 -3000H313V-59H-59V691H82V3000H-3000Z" />
      <g className="es-coast__land"><path d={COAST.main} /><path d={COAST.cozumel} /><path d={COAST.isla} /></g>
      <path className="es-coast__lagoon" d={COAST.lagoon} />
      {stops.map((z) => {
        const key = z.key, n = counts?.[key] ?? 0, left = west.includes(key)
        const body = (
          <>
            <circle className="es-coast__hit" cx={z.x + (left ? -50 : 50)} cy={z.y} r="26" />
            <circle className="es-coast__dot" cx={z.x} cy={z.y} r={n ? 5.5 : 3} />
            <text x={z.x + (left ? -12 : 13)} y={z.y + 5 + (offset[key] ?? 0)} textAnchor={left ? 'end' : 'start'}>{z.name}{n > 0 && <tspan className="es-coast__n" dx="5">{n}</tspan>}</text>
          </>
        )
        if (here) return <g key={key} className="es-coast__stop">{body}</g>
        return <a key={key} className={`es-coast__stop${n ? ' has' : ''}`} href={areaHref(lang, key)}>{body}</a>
      })}
      {point && <g className="es-coast__here"><circle cx={point.x} cy={point.y} r="15" /><circle cx={point.x} cy={point.y} r="6" /></g>}
    </svg>
  )
}

/** The same choice for an agency whose region has no drawing: its areas, large, with how many homes each has. */
export function AreaList({ lang, areas, counts, label }: { lang: Lang; areas: readonly Area[]; counts: Record<string, number>; label: string }) {
  const sorted = areas.toSorted((a, b) => (counts[b.key] ?? 0) - (counts[a.key] ?? 0))
  return <ul className="es-areas" aria-label={label}>{sorted.map((a) => <li key={a.key}><a href={areaHref(lang, a.key)}>{a.name}{counts[a.key] ? <span>{counts[a.key]}</span> : null}</a></li>)}</ul>
}
