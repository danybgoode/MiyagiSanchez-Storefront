/**
 * What each portal receives about a property (real-estate-agency D11, D12, D13). Pure: a row in, their format out. Callers
 * pass only `advertisable` rows, so an example or a sold house cannot reach a portal from here.
 */
import { AMENITIES, KINDS, OWNERSHIP, type Lang } from './catalog'
import { estateHref } from './address'
import { factsLine, meters, money, pesos, publicProperty, videoId, type PropertyRow } from './property'
import { phoneDigits, type SiteSettings } from './site'

const areaOf = (s: Seller, row: PropertyRow) => s.settings.areas.find((a) => a.key === row.data.zone)!
export interface Seller { settings: SiteSettings; origin: string }

const pageOf = (s: Seller, row: PropertyRow, lang: Lang = 'es') => `${s.origin}${estateHref(lang, 'properties', row.slug)}`
const photosOf = (row: PropertyRow) => row.photos.filter((p) => p.kind === 'photo').map((p) => p.url)

/** A portal needs somebody to call. Named before sending, so a refusal is ours and readable. */
export function sellerMissing(s: SiteSettings): string[] {
  return [[s.email, 'tu correo'], [phoneDigits(s.phone || s.whatsapp), 'tu teléfono']].filter(([ok]) => !ok).map(([, name]) => name as string)
}

// ── Mercado Libre ─────────────────────────────────────────────────────────────

/** They refuse contact details inside the text; the ad carries them in its own fields. */
export const withoutContact = (text: string): string =>
  text.replace(/(?:https?:\/\/|www\.)\S+/gi, '').replace(/[^\s@]+@[^\s@]+\.\w+/g, '').replace(/(?:\+?\d[\s().-]*){10,}/g, '').replace(/[ \t]{2,}/g, ' ').replace(/ +\n/g, '\n').trim()

export function mercadoLibreAd(s: Seller, row: PropertyRow) {
  const d = row.data, kind = KINDS[d.kind!], zone = areaOf(s, row)
  const at: Array<[string, string | null]> = [
    ['TOTAL_AREA', `${d.land_m2 ?? d.built_m2} m²`], ['COVERED_AREA', d.built_m2 ? `${d.built_m2} m²` : null],
    ['BEDROOMS', kind.rooms ? String(d.bedrooms ?? 0) : null], ['FULL_BATHROOMS', kind.built ? String(d.bathrooms ?? 0) : null], ['PARKING_LOTS', kind.built ? String(d.parking ?? 0) : null],
    ['IS_PROPERTY_IN_AUCTION', 'No'], ['HAS_HALF_BATH', kind.rooms && d.half_bathrooms ? 'Sí' : null], ['MAINTENANCE_FEE', d.maintenance_mxn ? `${d.maintenance_mxn} MXN` : null],
    ['UNIT_FLOOR', d.floor != null && kind.ml === 'MLM170375' ? String(d.floor) : null], ['FURNISHED', d.furnished === 'yes' ? 'Sí' : null], ['PROPERTY_CODE', String(row.ref)],
    ['LAND_ACCESS', d.kind === 'land' ? 'Otro' : null],
    ...d.amenities.map((a): [string, string | null] => [AMENITIES[a].ml ?? '', AMENITIES[a].ml ? 'Sí' : null]),
  ]
  const phone = phoneDigits(s.settings.phone || s.settings.whatsapp) ?? ''
  const video = videoId(d.video_url)
  return {
    category_id: kind.ml, title: d.title.es.slice(0, 200), price: d.price_mxn!, currency_id: 'MXN' as const,
    description: withoutContact(`${d.description.es}\n\n${d.ownership ? `${OWNERSHIP[d.ownership].es}.` : ''}\nEl precio no incluye impuestos, avalúo ni gastos de notario.`),
    pictures: photosOf(row), attributes: at.filter((a): a is [string, string] => !!a[0] && a[1] != null).map(([id, value_name]) => ({ id, value_name })),
    location: { address_line: [d.neighborhood, zone.name].filter(Boolean).join(', '), city_id: zone.ml, neighborhood: d.neighborhood, latitude: round(d.lat!, d.show_exact), longitude: round(d.lng!, d.show_exact) },
    contact: { name: s.settings.agent || s.settings.name, email: s.settings.email, phone, whatsapp: phoneDigits(s.settings.whatsapp) ?? phone },
    ...(video ? { video_id: video } : {}),
  }
}

// ── Proppit (Trovit, Mitula, Nestoria, Nuroa…) ────────────────────────────────

const xml = (v: string | number): string => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const tag = (name: string, value: string | number | null | undefined, attrs = '') => (value == null || value === '' ? '' : `<${name}${attrs}>${xml(value)}</${name}>`)
const round = (n: number, exact: boolean) => (exact ? n : Math.round(n * 100) / 100)

export function proppitFeed(s: Seller, rows: readonly PropertyRow[]): string {
  const phone = phoneDigits(s.settings.phone || s.settings.whatsapp), wa = phoneDigits(s.settings.whatsapp)
  const listings = sellerMissing(s.settings).length ? [] : rows.map((row) => {
    const d = row.data, k = KINDS[d.kind!], video = videoId(d.video_url)
    const amenities = [...new Set(d.amenities.map((a) => AMENITIES[a].proppit).filter((a): a is NonNullable<typeof a> => !!a))]
    const plans = row.photos.filter((p) => p.kind === 'plan').slice(0, 10)
    return [
      '<listing>', tag('reference_id', row.ref), '<contact>', tag('name', s.settings.agent || s.settings.name), tag('email', s.settings.email), tag('phone', `+${phone}`), tag('whatsapp', wa && `+${wa}`), '</contact>',
      tag('title', d.title.es), tag('description', d.description.es),
      '<prices>', tag('price', d.price_mxn, ' currency="MXN" operation="sale"'), '</prices>', tag('propertyType', k.proppit),
      '<coordinates>', tag('latitude', round(d.lat!, d.show_exact)), tag('longitude', round(d.lng!, d.show_exact)), '</coordinates>', tag('positionOnMap', d.show_exact ? 'Accurate' : 'Approximate'),
      // They require at least one of each in a home; a studio's single room counts as its bedroom.
      tag('bedrooms', k.rooms ? Math.max(1, d.bedrooms ?? 1) : 0), tag('bathrooms', k.built ? Math.max(1, d.bathrooms ?? 1) : 0), tag('halfBathrooms', d.half_bathrooms || null),
      tag('floorArea', k.built ? d.built_m2 : null, ' unit="sqm"'), tag('plotArea', d.land_m2, ' unit="sqm"'),
      tag('furnished', d.furnished === 'yes' ? 'FULLY' : d.furnished === 'partly' ? 'PARTIALLY' : d.furnished === 'no' ? 'UNFURNISHED' : null), tag('parkingSpaces', d.parking), tag('year', d.year), tag('communityFeesPrice', d.maintenance_mxn), tag('floor', d.floor),
      amenities.length ? `<amenities>${amenities.map((a) => tag('amenity', a)).join('')}</amenities>` : '',
      `<pictures>${photosOf(row).map((u) => tag('url', u)).join('')}</pictures>`, plans.length ? `<floorPlans>${plans.map((p) => tag('url', p.url)).join('')}</floorPlans>` : '',
      video ? `<videos>${tag('video', `https://www.youtube.com/watch?v=${video}`)}</videos>` : '', d.tour_url ? `<virtualTours>${tag('url', d.tour_url)}</virtualTours>` : '', '</listing>',
    ].join('')
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<listings>${listings.join('\n')}</listings>\n`
}

// ── Meta ads catalogue (home listings) ────────────────────────────────────────

const META_COLUMNS = ['home_listing_id', 'name', 'availability', 'description', 'address.addr1', 'address.city', 'address.region', 'address.country', 'address.postal_code', 'neighborhood[0]', 'latitude', 'longitude', 'image[0].url', 'price', 'url', 'num_beds', 'num_baths', 'property_type', 'area_size', 'area_unit'] as const
/** A cell that starts like a formula is text, whoever opens the file. */
const cell = (v: string | number | null | undefined) => { const t = String(v ?? ''), safe = /^[=+@\t]/.test(t) || /^-\D/.test(t) ? `'${t}` : t; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe }
export function metaFeed(s: Seller, rows: readonly PropertyRow[]): string {
  const lines = rows.map((row) => {
    const d = row.data, z = areaOf(s, row)
    return [row.ref, d.title.es, 'for_sale', d.description.es.slice(0, 4900), d.neighborhood || z.name, z.city, z.state, 'Mexico', '', d.neighborhood || z.name, round(d.lat!, d.show_exact), round(d.lng!, d.show_exact),
      photosOf(row)[0], `${d.price_mxn} MXN`, pageOf(s, row), d.bedrooms, d.bathrooms, KINDS[d.kind!].meta, d.built_m2 ?? d.land_m2, 'sq_m'].map(cell).join(',')
  })
  return `${META_COLUMNS.join(',')}\n${lines.join('\n')}${lines.length ? '\n' : ''}`
}

// ── Ready to paste: Facebook, Instagram, WhatsApp, Marketplace, Inmuebles24 ───

export interface Kit { link: string; link_en: string; facebook: string; instagram: string; whatsapp: string; english: string; portal: { title: string; price: string; description: string }; photos: string[] }
export function postKit(s: Seller, row: PropertyRow): Kit | null {
  const es = publicProperty(row, 'es', s.settings.areas), en = publicProperty(row, 'en', s.settings.areas)
  if (!es || !en) return null
  const place = (p: typeof es) => [p.neighborhood, p.area.name].filter((x, i, all) => x && all.indexOf(x) === i).join(', ')
  const has = (p: typeof es, lang: Lang) => p.amenities.slice(0, 6).map((a) => AMENITIES[a][lang]).join(', ')
  const first = (t: string) => t.split(/\n\s*\n/)[0]
  const link = pageOf(s, row), link_en = pageOf(s, row, 'en'), contact = s.settings.whatsapp || s.settings.phone
  const body = (p: typeof es, lang: Lang, url: string) => [
    p.title, '', `${place(p)}`, factsLine(p, lang), money(p).mxn + (p.price_usd ? ` (${money(p).usd})` : ''), '', first(p.description), has(p, lang) ? `\n${has(p, lang)}.` : '', '', lang === 'es' ? `Fotos y detalles: ${url}` : `Photos and details: ${url}`, contact && `WhatsApp: ${contact}`,
  ].filter((x) => x != null).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  const hash = [...new Set([es.area.name, es.area.city, es.area.state, 'BienesRaices', 'PropiedadesEnVenta'].map((w) => '#' + w.normalize('NFD').replace(/[\u0300-\u036f\s]/g, '')))].join(' ')
  return {
    link, link_en, facebook: body(es, 'es', link), english: body(en, 'en', link_en),
    instagram: [es.title, '', `${place(es)}. ${factsLine(es, 'es')}.`, money(es).mxn, '', first(es.description), '', 'Escríbenos por mensaje o entra al enlace del perfil.', '', hash].join('\n'),
    whatsapp: `*${es.title}*\n${place(es)}\n${factsLine(es, 'es')}\n${money(es).mxn}\n${link}`,
    portal: {
      title: es.title, price: String(es.price_mxn),
      description: [es.description, '', factsLine(es, 'es'), es.land_m2 && es.built_m2 ? `Terreno: ${meters(es.land_m2)}` : '', es.parking ? `Estacionamientos: ${es.parking}` : '', es.maintenance_mxn ? `Mantenimiento: ${pesos(es.maintenance_mxn)} MXN al mes` : '', es.amenities.length ? `Amenidades: ${es.amenities.map((a) => AMENITIES[a].es).join(', ')}` : '', es.ownership ? OWNERSHIP[es.ownership].es : '', `Número de propiedad: ${es.ref}`].filter(Boolean).join('\n'),
    },
    photos: es.photos.map((p) => p.url),
  }
}
