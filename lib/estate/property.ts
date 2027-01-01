/**
 * One property, pure (real-estate-agency D1, D8, D9, D10). The panel and Claude both write through `parseProperty`; every
 * reader (site, portals, kits) reads through `publicProperty`, which is where private facts stop: the street address, the
 * owner's permission and her notes never leave the back office.
 */
import { AMENITIES, FURNISHED, KINDS, OWNERSHIP, has, omit, type Amenity, type Furnished, type Kind, type Lang, type Ownership, type Status, type Words } from './catalog'
import { findArea, inMexico, type Area } from './areas'
import { slugify } from './text'

export const MAX_PHOTOS = 30
export interface Photo { url: string; kind: 'photo' | 'plan'; alt?: string }

export interface PropertyData {
  kind: Kind | null
  title: Words
  description: Words
  /** Whole pesos and whole dollars. Dollars are only ever typed, never converted (D10). */
  price_mxn: number | null
  price_usd: number | null
  /** The key of one of the agency's areas. */
  zone: string | null
  neighborhood: string
  lat: number | null
  lng: number | null
  show_exact: boolean
  built_m2: number | null
  land_m2: number | null
  bedrooms: number | null
  bathrooms: number | null
  half_bathrooms: number | null
  parking: number | null
  floor: number | null
  year: number | null
  maintenance_mxn: number | null
  furnished: Furnished | null
  delivery: 'ready' | 'presale' | null
  /** «2027-11»: when a presale is handed over. */
  delivery_date: string
  ownership: Ownership | null
  amenities: Amenity[]
  video_url: string
  tour_url: string
  // ── Private ──
  address: string
  owner_permission: boolean
  notes: string
}

export interface PropertyRow {
  id: string
  site_id: string
  ref: number
  slug: string
  status: Status
  is_example: boolean
  featured: boolean
  data: PropertyData
  photos: Photo[]
  channels: Record<string, ChannelState | undefined>
  published_at: string | null
  created_at: string
  updated_at: string
}
export interface ChannelState { id?: string; permalink?: string | null; status?: string; at?: string; error?: string | null }

export const EMPTY_PROPERTY: PropertyData = {
  kind: null, title: { es: '', en: '' }, description: { es: '', en: '' }, price_mxn: null, price_usd: null, zone: null, neighborhood: '',
  lat: null, lng: null, show_exact: false, built_m2: null, land_m2: null, bedrooms: null, bathrooms: null, half_bathrooms: null, parking: null,
  floor: null, year: null, maintenance_mxn: null, furnished: null, delivery: null, delivery_date: '', ownership: null, amenities: [],
  video_url: '', tour_url: '', address: '', owner_permission: false, notes: '',
}

const LIMITS = {
  price_mxn: [1, 5_000_000_000], price_usd: [1, 500_000_000], built_m2: [1, 100_000], land_m2: [1, 100_000_000], bedrooms: [0, 50], bathrooms: [0, 50],
  half_bathrooms: [0, 20], parking: [0, 100], floor: [0, 100], year: [1900, 2040], maintenance_mxn: [0, 1_000_000],
} as const
const NUMBER_NAMES: Record<keyof typeof LIMITS, string> = {
  price_mxn: 'el precio en pesos', price_usd: 'el precio en dólares', built_m2: 'los metros construidos', land_m2: 'los metros de terreno', bedrooms: 'las recámaras',
  bathrooms: 'los baños', half_bathrooms: 'los medios baños', parking: 'los estacionamientos', floor: 'el piso', year: 'el año', maintenance_mxn: 'el mantenimiento',
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '')
const videoId = (url: string): string | null => /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(url)?.[1] ?? null
const tourId = (url: string): string | null => /^(?:https?:\/\/)?my\.matterport\.com\/show\/?\?(?:.*&)?m=([A-Za-z0-9]{6,20})/.exec(url)?.[1] ?? null
export { videoId, tourId }

/**
 * Merge what somebody typed over what was saved. Only keys present in `input` change, so «baja el precio a 5 millones»
 * touches nothing else; `null` or '' clears a field. Anything unreadable is refused by name instead of being dropped.
 */
export function parseProperty(input: Record<string, unknown>, areas: readonly Area[], base: PropertyData = EMPTY_PROPERTY): { ok: true; data: PropertyData } | { ok: false; error: string } {
  const out: PropertyData = { ...EMPTY_PROPERTY, ...base, title: { ...EMPTY_PROPERTY.title, ...base.title }, description: { ...EMPTY_PROPERTY.description, ...base.description } }
  const given = (k: string) => Object.hasOwn(input, k) && input[k] !== undefined
  const empty = (k: string) => input[k] === null || input[k] === ''
  const choice = <T extends object>(k: string, table: T, name: string): string | null => {
    if (!given(k)) return null
    if (empty(k)) { (out as unknown as Record<string, unknown>)[k] = null; return null }
    if (!has(table, input[k])) return `No reconozco ${name}. Opciones: ${Object.keys(table).join(', ')}.`
    ;(out as unknown as Record<string, unknown>)[k] = input[k]
    return null
  }
  for (const problem of [
    choice('kind', KINDS, 'el tipo de propiedad'), choice('ownership', OWNERSHIP, 'la forma de propiedad'),
    choice('furnished', FURNISHED, 'si está amueblada'), choice('delivery', { ready: 1, presale: 1 }, 'la entrega'),
  ]) if (problem) return { ok: false, error: problem }

  if (given('zone')) {
    const area = empty('zone') ? null : findArea(areas, input.zone)
    if (!empty('zone') && !area) return { ok: false, error: `No reconozco la zona. Tus zonas: ${areas.map((a) => a.name).join(', ')}. Puedes agregar otra en «Mi sitio».` }
    out.zone = area?.key ?? null
  }

  for (const key of Object.keys(LIMITS) as Array<keyof typeof LIMITS>) {
    if (!given(key)) continue
    if (empty(key)) { out[key] = null; continue }
    const n = typeof input[key] === 'number' ? input[key] : Number(String(input[key]).replace(/[$,\s]/g, ''))
    const [min, max] = LIMITS[key]
    if (!Number.isFinite(n) || n < min || n > max) return { ok: false, error: `Revisa ${NUMBER_NAMES[key]}: debe ser un número entre ${min.toLocaleString('es-MX')} y ${max.toLocaleString('es-MX')}.` }
    out[key] = key === 'built_m2' || key === 'land_m2' ? Math.round(n * 10) / 10 : Math.round(n)
  }

  for (const [flat, field, lang, max] of [
    ['title_es', 'title', 'es', 90], ['title_en', 'title', 'en', 90], ['description_es', 'description', 'es', 5000], ['description_en', 'description', 'en', 5000],
  ] as const) if (given(flat)) out[field] = { ...out[field], [lang]: text(input[flat], max) }

  if (given('neighborhood')) out.neighborhood = text(input.neighborhood, 80)
  if (given('address')) out.address = text(input.address, 200)
  if (given('notes')) out.notes = text(input.notes, 3000)
  for (const k of ['show_exact', 'owner_permission'] as const) if (given(k)) out[k] = input[k] === true || input[k] === 'true' || input[k] === 'on'

  if (given('lat') || given('lng')) {
    if (empty('lat') || empty('lng')) { out.lat = null; out.lng = null } else {
      const lat = Number(input.lat ?? out.lat), lng = Number(input.lng ?? out.lng)
      if (!inMexico(lat, lng)) return { ok: false, error: 'El punto en el mapa debe estar en México.' }
      out.lat = lat; out.lng = lng
    }
  }
  if (given('delivery_date')) {
    const d = text(input.delivery_date, 10)
    if (d && !/^20\d\d-(0[1-9]|1[0-2])$/.test(d)) return { ok: false, error: 'La fecha de entrega va como año y mes, por ejemplo 2027-11.' }
    out.delivery_date = d
  }
  if (given('video_url')) {
    const v = text(input.video_url, 300)
    if (v && !videoId(v)) return { ok: false, error: 'El video debe ser un enlace de YouTube.' }
    out.video_url = v
  }
  if (given('tour_url')) {
    const v = text(input.tour_url, 300)
    if (v && !tourId(v)) return { ok: false, error: 'El recorrido 360 debe ser un enlace de Matterport.' }
    out.tour_url = v
  }
  if (given('amenities')) {
    if (!Array.isArray(input.amenities)) return { ok: false, error: 'Las amenidades van como lista.' }
    const unknown = input.amenities.filter((a) => !has(AMENITIES, a))
    if (unknown.length) return { ok: false, error: `No reconozco estas amenidades: ${unknown.map(String).join(', ').slice(0, 200)}. Opciones: ${Object.keys(AMENITIES).join(', ')}.` }
    out.amenities = [...new Set(input.amenities as Amenity[])]
  }
  return { ok: true, data: out }
}

/** What a property still needs before anybody can see it (D9), in the words she reads. Empty means ready. */
export function missingToPublish(data: PropertyData, photos: readonly Photo[]): string[] {
  const kind = data.kind ? KINDS[data.kind] : null
  const need: Array<[unknown, string]> = [
    [data.kind, 'el tipo de propiedad'],
    [data.title.es, 'el título en español'],
    [data.description.es.length >= 40, 'la descripción en español (al menos una o dos frases)'],
    [data.price_mxn, 'el precio en pesos (la ley pide pesos; los dólares son opcionales)'],
    [data.zone, 'la zona'],
    [data.lat != null && data.lng != null, 'el punto en el mapa'],
    [!kind?.built || data.built_m2, 'los metros construidos'],
    [!kind?.land || data.land_m2, 'los metros de terreno'],
    [!kind?.rooms || data.bedrooms != null, 'las recámaras'],
    [!kind?.rooms || data.bathrooms, 'los baños'],
    [data.ownership, 'la forma de propiedad (escritura, fideicomiso o preventa)'],
    [photos.some((p) => p.kind === 'photo'), 'al menos una foto'],
    [data.owner_permission, 'confirmar que tienes el permiso por escrito del dueño'],
  ]
  return need.filter(([ok]) => !ok).map(([, name]) => name)
}

export const PUBLIC_STATUSES: readonly Status[] = ['published', 'reserved', 'sold']

/** D8: examples stand in only while there is nothing real to show. */
export function visibleProperties(rows: readonly PropertyRow[]): PropertyRow[] {
  const shown = rows.filter((r) => PUBLIC_STATUSES.includes(r.status) && r.data.kind && r.data.zone && r.data.price_mxn)
  const real = shown.filter((r) => !r.is_example)
  const order: Partial<Record<Status, number>> = { published: 0, reserved: 1, sold: 2 }
  return (real.length ? real : shown).toSorted((a, b) =>
    (order[a.status] ?? 9) - (order[b.status] ?? 9) || Number(b.featured) - Number(a.featured) || (b.published_at ?? '').localeCompare(a.published_at ?? ''))
}

/** What a portal or an ad feed may carry: real, for sale today. Never an example (D8). */
export function advertisable(rows: readonly PropertyRow[]): PropertyRow[] {
  return rows.filter((r) => !r.is_example && r.status === 'published' && missingToPublish(r.data, r.photos).length === 0)
}

export type PublicProperty = Omit<PropertyData, 'title' | 'description' | 'address' | 'owner_permission' | 'notes' | 'kind' | 'zone' | 'price_mxn'> & {
  id: string; ref: number; slug: string; status: Status; is_example: boolean; featured: boolean
  kind: Kind; zone: string; area: Area; price_mxn: number; title: string; description: string; photos: Photo[]; plans: Photo[]; updated_at: string
}

/** One language, no private facts. A missing English text falls back to Spanish rather than to a blank page. */
export function publicProperty(row: PropertyRow, lang: Lang, areas: readonly Area[]): PublicProperty | null {
  const { kind, zone, price_mxn } = row.data, area = areas.find((a) => a.key === zone)
  if (!kind || !zone || !area || !price_mxn) return null
  const all = { ...EMPTY_PROPERTY, ...row.data }, { title, description } = all
  const rest = omit(all, 'title', 'description', 'address', 'owner_permission', 'notes')
  const near = (n: number | null) => (n == null ? null : rest.show_exact ? n : Math.round(n * 100) / 100)
  return {
    ...rest, kind, zone, area, price_mxn, lat: near(rest.lat), lng: near(rest.lng),
    id: row.id, ref: row.ref, slug: row.slug, status: row.status, is_example: row.is_example, featured: row.featured, updated_at: row.updated_at,
    title: title[lang] || title.es, description: description[lang] || description.es,
    photos: row.photos.filter((p) => p.kind !== 'plan'), plans: row.photos.filter((p) => p.kind === 'plan'),
  }
}

/** The number keeps two houses with the same title apart and lets her find a property from its address. */
export const propertySlug = (data: PropertyData, ref: number): string => `${slugify(data.title.es) || 'propiedad'}-${ref}`

export const pesos = (n: number): string => `$${n.toLocaleString('en-US')}`
export const money = (p: Pick<PublicProperty, 'price_mxn' | 'price_usd'>): { mxn: string; usd: string | null } => ({
  mxn: `${pesos(p.price_mxn)} MXN`, usd: p.price_usd ? `${pesos(p.price_usd)} USD` : null,
})
export const meters = (n: number): string => `${n.toLocaleString('en-US')} m²`

/** «3 recámaras · 2.5 baños · 185 m²», only what is known. */
export function factsLine(p: Pick<PublicProperty, 'bedrooms' | 'bathrooms' | 'half_bathrooms' | 'built_m2' | 'land_m2' | 'kind'>, lang: Lang): string {
  const es = lang === 'es', parts: string[] = []
  if (KINDS[p.kind].rooms && p.bedrooms) parts.push(es ? `${p.bedrooms} ${p.bedrooms === 1 ? 'recámara' : 'recámaras'}` : `${p.bedrooms} ${p.bedrooms === 1 ? 'bedroom' : 'bedrooms'}`)
  if (p.bathrooms) {
    const n = p.bathrooms + (p.half_bathrooms ?? 0) * 0.5
    parts.push(es ? `${n} ${n === 1 ? 'baño' : 'baños'}` : `${n} ${n === 1 ? 'bath' : 'baths'}`)
  }
  if (p.built_m2) parts.push(meters(p.built_m2))
  else if (p.land_m2) parts.push(es ? `${meters(p.land_m2)} de terreno` : `${meters(p.land_m2)} lot`)
  return parts.join(' · ')
}
