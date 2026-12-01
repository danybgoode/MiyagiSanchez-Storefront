/**
 * lib/puesto.ts — the free Puesto (epic puesto-tier, 2026-11-30): what the «Se vende» campaign promises a person who
 * opens one, decided in ONE pure place. No I/O, no `next/*`; `lib/puesto-server.ts` and `/api/puesto/*` do the I/O.
 *
 * The tier Daniel approved: up to 15 live listings, 10 AI photos and 30 chat answers a month (the two AI amounts live
 * in `lib/plan-allowances.ts`), selling, renting by the day or taking orders «desde» a price, paid by card, transfer or
 * cash. The plan itself is `puesto` in `lib/plan.ts`, written as the `plan_puesto` marker when the Puesto opens.
 *
 * The flow (v2, 2026-11-30 — Daniel: "why don't we use the prompt to shop?"): an ad (a cartulina) → `/puesto?card=…`
 * → the shop builder's own describe box, with example sentences for THAT card → the builder's preview → «Abrir mi
 * Puesto» (the builder's keep, with a Puesto hint) → photos, payments, «Publicar» → the builder's share moment. This
 * module only holds what the builder does not: the card presets, and the 15-listing cap.
 *
 * v3 (same day, after Daniel's phone walkthrough): the ads promise ONE thing published, so `/puesto` previews an AD,
 * not a shop. One sentence (`/api/p2s/intake/text`) or one photo (`/api/p2s/intake/photo`) → the ad as buyers see it
 * → «Publicar mi anuncio», which is the sign-up → `/api/puesto/publish` opens the Puesto and publishes it → the share
 * screen. The listing helpers below are the v1 ones, restored, with delivery made optional.
 */

import { isLikelyListingId } from './route-shape'
import { CATALOG_CATEGORY_KEYS, type CatalogImportRow } from './catalog-import'
import type { CategoryKey } from './types'

/** Live listings a Puesto may have at once. The 16th is where the Tienda prompt appears. */
export const PUESTO_LISTING_CAP = 15

export type PuestoMode = 'vender' | 'rentar' | 'pedido'
export const PUESTO_MODES: readonly PuestoMode[] = ['vender', 'rentar', 'pedido']

export type RatePeriod = 'dia' | 'semana' | 'mes'
const RATE_PERIODS: readonly RatePeriod[] = ['dia', 'semana', 'mes']

/** A mode from the URL, a form or the text intake, or null. */
export function readMode(raw: unknown): PuestoMode | null {
  return typeof raw === 'string' && (PUESTO_MODES as readonly string[]).includes(raw) ? (raw as PuestoMode) : null
}

/** What a campaign card presets on the landing. Unknown or missing cards get `DEFAULT_PRESET`. */
export interface CardPreset {
  /** The cartulina's own words, so the landing shows the sign that was tapped. */
  t1: string
  t2?: string
  big?: string
  unit?: string
  color: 'amarillo' | 'rosa' | 'verde' | 'naranja' | 'blanco' | 'rojo'
  mode: PuestoMode
  category?: CategoryKey
  /** The three lines under the box: the tool that card promised, said plainly. */
  ticks: readonly [string, string, string]
}

export type PuestoExample = { label: string; text: string }

/**
 * The describe box's chips, per kind of card: whole sentences a person could send as is. Rental cards show rentals,
 * made-to-order cards show orders, and so on — the chips are the fastest proof the box is for THEM, and the sentence
 * is what makes the builder pick the right shape (rentals, made to order, products).
 */
const EXAMPLES_RENT: readonly PuestoExample[] = [
  { label: 'Sillas y mesas', text: 'Rento 40 sillas y 10 mesas para posadas y fiestas en Iztapalapa, por día' },
  { label: 'Brincolín', text: 'Rento un brincolín y un inflable para fiestas infantiles, con entrega en la colonia' },
  { label: 'Traje de Santa', text: 'Rento mi traje de Santa Claus completo por día, para posadas y fiestas' },
  { label: 'Lona y manteles', text: 'Rento lona de 6 por 8 metros y manteles para posadas, con instalación, por día' },
  { label: 'Bocina y micrófono', text: 'Rento bocina grande con micrófono inalámbrico para posadas y cumpleaños, por día' },
  { label: 'Vestidos de fiesta', text: 'Rento vestidos de fiesta tallas chica y mediana para cenas y graduaciones, por día' },
]
const EXAMPLES_ORDER: readonly PuestoExample[] = [
  { label: 'Piñatas', text: 'Hago piñatas sobre pedido, desde $180, de estrella, torito o del personaje que quieras' },
  { label: 'Pasteles', text: 'Hago pasteles y postres por pedido para fiestas, con entrega en la colonia' },
  { label: 'Tamales', text: 'Hago tamales sobre pedido por docena, verdes, rojos y de rajas, para tu posada' },
  { label: 'Aguinaldos', text: 'Armo bolsitas de aguinaldo con dulces para posadas, desde $25 la pieza, sobre pedido' },
  { label: 'Coronas navideñas', text: 'Hago coronas y arreglos navideños sobre pedido, desde $250, con entrega en la colonia' },
  { label: 'Tejido', text: 'Tejo amigurumis, gorros y cobijas a mano, sobre pedido' },
]
const EXAMPLES_SELL: readonly PuestoExample[] = [
  { label: 'Mudanza', text: 'Me mudo y vendo sala, comedor, refri, bici y lo que no cabe en el camión' },
  { label: 'Ropa', text: 'Vendo ropa que ya no me pongo, tallas M y L, algunas con etiqueta' },
  { label: 'Celular', text: 'Vendo mi celular Samsung A54 de 128 GB, con caja y cargador, sin detalles' },
  { label: 'Consola', text: 'Vendo mi PlayStation 4 con dos controles y tres juegos, todo funciona' },
  { label: 'Carriola', text: 'Vendo carriola y portabebé en buen estado, mi bebé ya creció' },
  { label: 'Ejercicio', text: 'Vendo mi caminadora, unas pesas y una bici fija, casi nuevas' },
]
/** The «¿Cuánto es lo menos?» cards: the things people haggle over, said with a real price on them. */
const EXAMPLES_OFFERS: readonly PuestoExample[] = [
  { label: 'Celular', text: 'Vendo mi iPhone 12 de 128 GB en $5,500, batería al 86%, escucho ofertas' },
  { label: 'Pantalla', text: 'Vendo pantalla de 50 pulgadas con control en $4,000, acepto ofertas razonables' },
  { label: 'Refri', text: 'Vendo refri de dos puertas en $3,500, funciona perfecto, se aceptan ofertas' },
  { label: 'Consola', text: 'Vendo Nintendo Switch con dos juegos en $3,800, recibo ofertas' },
  { label: 'Sala', text: 'Vendo sala de tres piezas en buen estado en $4,500, escucho ofertas' },
  { label: 'Bici', text: 'Vendo mi bici de montaña rodada 29 en $3,200, la usé dos veces, acepto ofertas' },
]
const EXAMPLES_SPORTS: readonly PuestoExample[] = [
  { label: 'Caminadora', text: 'Vendo mi caminadora plegable, casi nueva, y unas pesas' },
  { label: 'Bici', text: 'Vendo mi bici de montaña rodada 29, la usé dos veces' },
  { label: 'Gimnasio en casa', text: 'Vendo banco, barra, discos y mancuernas del gimnasio de la casa' },
  { label: 'Mancuernas', text: 'Vendo un par de mancuernas de 10 kilos y unas ligas, casi nuevas' },
  { label: 'Elíptica', text: 'Vendo elíptica casi sin uso, se dobla para guardarla' },
  { label: 'Pádel', text: 'Vendo raqueta de pádel con funda y pelotas, la usé un mes' },
]
const EXAMPLES_HOME: readonly PuestoExample[] = [
  { label: 'Tiliches', text: 'Vendo lo del cuarto de los tiliches: lámparas, sillas, un horno y juguetes' },
  { label: 'Mudanza', text: 'Me mudo y vendo sala, comedor, refri, bici y lo que no cabe en el camión' },
  { label: 'Cocina', text: 'Vendo trastes, una batidora y un horno de microondas casi sin uso' },
  { label: 'Árbol de Navidad', text: 'Vendo árbol de Navidad de 2 metros con luces y esferas, completo' },
  { label: 'Juguetes', text: 'Vendo juguetes en buen estado: carritos, muñecas y un triciclo' },
  { label: 'Herramienta', text: 'Vendo taladro, caja de herramientas y una escalera de aluminio' },
]
const EXAMPLES_CLOSET: readonly PuestoExample[] = [
  { label: 'Ropa', text: 'Vendo ropa que ya no me pongo, tallas M y L, algunas con etiqueta' },
  { label: 'Vestido de XV', text: 'Vendo mi vestido de XV color rosa, talla 7, usado una noche' },
  { label: 'Tenis', text: 'Vendo tenis de marca casi nuevos, del 26 y 27' },
  { label: 'Chamarras', text: 'Vendo chamarras de invierno talla M, una de piel, poco uso' },
  { label: 'Ropa de bebé', text: 'Vendo ropa de bebé de 0 a 12 meses por paquete, como nueva' },
  { label: 'Bolsas', text: 'Vendo bolsas y carteras originales con poco uso' },
]

/** The chips for a card: by its category first, then by what the card does (rent, to order, offers, general). Six each. */
export function examplesFor(preset: CardPreset): readonly PuestoExample[] {
  if (preset.mode === 'rentar') return EXAMPLES_RENT
  if (preset.mode === 'pedido') return EXAMPLES_ORDER
  if (preset.category === 'deportes') return EXAMPLES_SPORTS
  if (preset.category === 'moda') return EXAMPLES_CLOSET
  if (preset.category === 'hogar') return EXAMPLES_HOME
  if (preset.ticks === TICKS_OFFERS) return EXAMPLES_OFFERS
  return EXAMPLES_SELL
}

const TICKS_GENERAL = ['Una frase o una foto, y tu Puesto se arma solo', 'Un link con tus cosas y tus precios', 'Cobra con tarjeta, transferencia o efectivo'] as const
const TICKS_INBOX = ['Todos tus mensajes en un solo lugar', 'El chat contesta lo que ya está en tu anuncio', 'Cobra con tarjeta, transferencia o efectivo'] as const
const TICKS_RENT = ['Precio por día, y quien renta escoge sus fechas', 'Todas tus rentas en un solo link', 'Cobra con tarjeta, transferencia o efectivo'] as const
const TICKS_ORDER = ['Pon «precio desde» y tu tiempo de entrega', 'Recibe los pedidos en un solo lugar', 'Cobra con tarjeta, transferencia o efectivo'] as const
const TICKS_OFFERS = ['Pon tu precio de verdad', 'Recibe ofertas y tú decides', 'Cobra con tarjeta, transferencia o efectivo'] as const

/**
 * The final-list cards (artifact «Se Vende» v4, 30 Nov). Keys are the ids the ad links carry (`?card=f-sigue`). Kept
 * here, not in a CMS: a card is copy Daniel approved word for word, and a typo in an ad's landing is a broken promise.
 */
export const CARD_PRESETS: Readonly<Record<string, CardPreset>> = Object.freeze({
  'f-cuarenta': { t1: 'Cuarenta sillas, veinte clientes', t2: '(y todo se maneja desde un solo lugar)', big: '1', unit: 'lugar para todo', color: 'amarillo', mode: 'rentar', category: 'hogar', ticks: TICKS_RENT },
  'f-urge': { t1: 'Sillas y mesas para la posada', t2: '¿A todos les urge?', big: '1', unit: 'lugar para atenderlos a todos', color: 'rosa', mode: 'rentar', category: 'hogar', ticks: TICKS_RENT },
  'f-whatsapp': { t1: '¿Tu WhatsApp se ve así?', t2: 'Ordénalo todo desde un solo lugar', color: 'blanco', mode: 'vender', ticks: TICKS_INBOX },
  'f-inbox': { t1: '¿Precio por inbox?', t2: 'Depende. Y ahora se lo contestas a todos desde un solo lugar.', big: 'desde', unit: '$___', color: 'naranja', mode: 'pedido', ticks: TICKS_ORDER },
  'f-catalogo': { t1: '¿Me pasas tu catálogo?', t2: 'Compártelo siempre actualizado', big: '1', unit: 'link', color: 'verde', mode: 'vender', ticks: TICKS_GENERAL },
  'f-reloj': { t1: '¿Nos vemos abajo del reloj?', t2: 'Define tus puntos de entrega en un solo lugar', big: '1', unit: 'lista, todos tus puntos', color: 'amarillo', mode: 'vender', ticks: TICKS_GENERAL },
  'f-sigue': { t1: '¿Sigue disponible?', t2: '(ya no tienes que contestar eso)', big: '1', unit: 'chat que contesta por ti', color: 'verde', mode: 'vender', ticks: TICKS_INBOX },
  'f-link': { t1: 'Un solo link', t2: 'y lo compartes en tus 14 grupos de venta', big: '1', unit: 'link', color: 'naranja', mode: 'vender', ticks: TICKS_GENERAL },
  'f-dolar': { t1: 'Ya no le pongas $1', t2: 'pon tu precio de verdad y recibe ofertas', big: '$1', unit: 'nunca más', color: 'verde', mode: 'vender', ticks: TICKS_OFFERS },
  'f-menos': { t1: '¿Cuánto es lo menos?', t2: '(que te lo digan con una oferta)', big: 'Ofertas', unit: 'en un solo lugar', color: 'blanco', mode: 'vender', ticks: TICKS_OFFERS },
  'f-fia': { t1: 'Hoy no se fía', t2: 'pero sí se aceptan ofertas', big: 'Tú', unit: 'decides', color: 'naranja', mode: 'vender', ticks: TICKS_OFFERS },
  'f-pasele': { t1: 'Pásele, güerita', t2: '¿qué va a vender hoy?', big: '1', unit: 'foto y listo', color: 'amarillo', mode: 'vender', ticks: TICKS_GENERAL },
  'f-pesas': { t1: 'Pesas casi nuevas', t2: '(solo las cargué del coche a la casa)', big: '1', unit: 'foto', color: 'rojo', mode: 'vender', category: 'deportes', ticks: TICKS_GENERAL },
  'f-bici': { t1: 'Bici casi nueva', t2: '(de verdad, la usé dos veces)', big: '1', unit: 'foto', color: 'verde', mode: 'vender', category: 'deportes', ticks: TICKS_GENERAL },
  'f-caminadora': { t1: 'Caminadora casi nueva', t2: '(de verdad, la usé dos veces)', big: '1', unit: 'foto', color: 'amarillo', mode: 'vender', category: 'deportes', ticks: TICKS_GENERAL },
  'f-nolopones': { t1: '¿No te lo pones?', t2: 'Que se lo ponga alguien más', big: '1', unit: 'foto', color: 'rosa', mode: 'vender', category: 'moda', ticks: TICKS_GENERAL },
  'f-tiliches': { t1: 'Saca los tiliches', big: '1', unit: 'foto por cada uno', color: 'naranja', mode: 'vender', category: 'hogar', ticks: TICKS_GENERAL },
  'f-triques': { t1: 'Saca los triques', big: '1', unit: 'foto por cada uno', color: 'blanco', mode: 'vender', category: 'hogar', ticks: TICKS_GENERAL },
})

export const DEFAULT_PRESET: CardPreset = CARD_PRESETS['f-pasele']

/** The preset for a card id from the URL. `Object.hasOwn`: "constructor" or "__proto__" must not find a prototype key. */
export function presetFor(card: string | null | undefined): { id: string; preset: CardPreset } {
  const id = typeof card === 'string' ? card.trim().toLowerCase() : ''
  return id && Object.hasOwn(CARD_PRESETS, id) ? { id, preset: CARD_PRESETS[id] } : { id: 'f-pasele', preset: DEFAULT_PRESET }
}


// ── The listing the photo became ───────────────────────────────────────────────────────────────────────────────

/** What the review screen sends to `POST /api/puesto/publish`. Validated by `validatePuestoListing`, never trusted. */
export interface PuestoListingInput {
  title: string
  description: string
  category: CategoryKey
  mode: PuestoMode
  /** Pesos. Required: a Puesto never publishes the $1 the ads make fun of. */
  price: number
  /** Rentals only. */
  ratePeriod?: RatePeriod
  /** Made-to-order only: days to make it. */
  leadDays?: number
  delivery: { ship: boolean; meetPoint?: string }
  /** The photo the intake stored (our R2), or none. */
  imageUrl?: string
}

export type PuestoValidation = { ok: true; listing: PuestoListingInput } | { ok: false; field: string; error: string }

const MAX_PRICE = 10_000_000

/**
 * Validate a review screen's body. Everything is re-read here: the client's preset is a suggestion, the server is the
 * authority. The image must be OUR public bucket's URL (the intake stored it), never a stranger's link.
 */
export function validatePuestoListing(raw: unknown, ownImageBase: string | null): PuestoValidation {
  if (!raw || typeof raw !== 'object') return { ok: false, field: 'body', error: 'Datos inválidos.' }
  const r = raw as Record<string, unknown>
  const title = typeof r.title === 'string' ? r.title.trim() : ''
  if (title.length < 5 || title.length > 100) return { ok: false, field: 'title', error: 'El título debe tener entre 5 y 100 caracteres.' }
  const description = typeof r.description === 'string' ? r.description.trim().slice(0, 2000) : ''
  const category = typeof r.category === 'string' && (CATALOG_CATEGORY_KEYS as readonly string[]).includes(r.category) ? (r.category as CategoryKey) : null
  if (!category) return { ok: false, field: 'category', error: 'Escoge una categoría.' }
  const mode = readMode(r.mode)
  if (!mode) return { ok: false, field: 'mode', error: 'Escoge si vendes, rentas o haces sobre pedido.' }
  const price = typeof r.price === 'number' ? r.price : typeof r.price === 'string' ? Number(r.price) : NaN
  if (!Number.isFinite(price) || price < 2 || price > MAX_PRICE) return { ok: false, field: 'price', error: 'Pon un precio de verdad (mínimo $2).' }
  const ratePeriod = mode === 'rentar' ? (RATE_PERIODS.includes(r.ratePeriod as RatePeriod) ? (r.ratePeriod as RatePeriod) : 'dia') : undefined
  const leadRaw = Number(r.leadDays)
  const leadDays = mode === 'pedido' && Number.isInteger(leadRaw) && leadRaw >= 1 && leadRaw <= 120 ? leadRaw : undefined
  const d = r.delivery && typeof r.delivery === 'object' ? (r.delivery as Record<string, unknown>) : {}
  const meetPoint = typeof d.meetPoint === 'string' && d.meetPoint.trim() ? d.meetPoint.trim().slice(0, 120) : undefined
  // v3: the ad preview asks no delivery question (the person can add it later); both stay optional.
  const ship = d.ship === true
  let imageUrl: string | undefined
  if (typeof r.imageUrl === 'string' && r.imageUrl) {
    if (!ownImageBase || !r.imageUrl.startsWith(ownImageBase.replace(/\/+$/, '') + '/')) return { ok: false, field: 'imageUrl', error: 'La foto no es válida. Tómala de nuevo.' }
    imageUrl = r.imageUrl
  }
  return { ok: true, listing: { title, description, category, mode, price: Math.round(price * 100) / 100, ratePeriod, leadDays, delivery: { ship, meetPoint }, imageUrl } }
}

const PERIOD_WORD: Record<RatePeriod, string> = { dia: 'día', semana: 'semana', mes: 'mes' }

/** The lines the Puesto adds under the AI's description, so a buyer reads how to get it without asking. */
export function puestoDescription(l: PuestoListingInput): string {
  const lines: string[] = []
  if (l.description) lines.push(l.description)
  if (l.mode === 'pedido') lines.push(`Precio desde $${l.price.toLocaleString('es-MX')}${l.leadDays ? ` · listo en ${l.leadDays} día${l.leadDays === 1 ? '' : 's'}` : ''}. Pregunta por tu pedido.`)
  if (l.mode === 'rentar') lines.push(`Renta: $${l.price.toLocaleString('es-MX')} por ${PERIOD_WORD[l.ratePeriod ?? 'dia']}. Escoge tus fechas.`)
  const how = [l.delivery.ship ? 'envío' : null, l.delivery.meetPoint ? `entrega en ${l.delivery.meetPoint}` : null].filter(Boolean)
  if (how.length) lines.push(`Entrega: ${how.join(' o ')}.`)
  return lines.join('\n\n')
}

/**
 * The catalog row the Puesto publishes, through the SAME create path as the importer (`lib/seller-product-create.ts`).
 * A rental is a `rental` listing with its rate period in `attrs` (what the rental PDP's date picker reads); a
 * made-to-order item is a product whose price is marked «desde» in metadata and in the description.
 */
export function puestoRow(l: PuestoListingInput): { row: CatalogImportRow; metadata: Record<string, unknown> } {
  const row: CatalogImportRow = {
    title: l.title,
    description: puestoDescription(l),
    price: l.price,
    currency: 'MXN',
    category: l.category,
    listing_type: l.mode === 'rentar' ? 'rental' : 'product',
    ...(l.mode === 'vender' ? { condition: 'good' as const, quantity: 1 } : {}),
    ...(l.mode === 'pedido' ? { quantity: 1 } : {}),
    ...(l.imageUrl ? { images: [l.imageUrl] } : {}),
    ...(l.mode === 'rentar' ? { attrs: { rate_period: l.ratePeriod ?? 'dia' } } : {}),
  }
  const metadata: Record<string, unknown> = {
    source: 'puesto',
    puesto_mode: l.mode,
    ...(l.mode === 'pedido' ? { price_mode: 'desde', ...(l.leadDays ? { lead_days: l.leadDays } : {}) } : {}),
    ...(l.delivery.meetPoint ? { meet_point: l.delivery.meetPoint } : {}),
  }
  return { row, metadata }
}

// ── The cap ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type CapDecision = { allowed: true; live: number } | { allowed: false; live: number; code: 'puesto_full' }

/** May a Puesto publish one more? Counts LIVE listings only: a sold or paused one frees its place. */
export function decidePuestoCap(liveListings: number, adding = 1): CapDecision {
  const live = Math.max(0, Math.floor(liveListings))
  return live + adding <= PUESTO_LISTING_CAP ? { allowed: true, live } : { allowed: false, live, code: 'puesto_full' }
}

export const PUESTO_FULL_MESSAGE = `Tu Puesto ya tiene ${PUESTO_LISTING_CAP} cosas publicadas. Quita una o pásate al Plan Tienda para publicar sin límite.`

/**
 * Live listings from the seller catalog's `status_counts` (backend `seller-catalog-query.ts`): an active listing in
 * stock (`activo`) or made to order (`sobre_pedido`). A sold-out (`agotado`), paused or draft one frees its place.
 * Missing or malformed counts read as null — "could not count" — never as zero, which would let a full Puesto add more.
 */
export function liveFromStatusCounts(counts: unknown): number | null {
  if (!counts || typeof counts !== 'object') return null
  const c = counts as Record<string, unknown>
  const a = c.activo, b = c.sobre_pedido
  if (typeof a !== 'number' || !Number.isFinite(a)) return null
  return a + (typeof b === 'number' && Number.isFinite(b) ? b : 0)
}

// ── The Puesto's name and its sharing ─────────────────────────────────────────────────────────────────────────────

/** «El Puesto de Lupita» from the account's first name; a plain «Mi Puesto» when there is none. */
export function puestoName(firstName: string | null | undefined): string {
  const first = (firstName ?? '').trim().split(/\s+/)[0] ?? ''
  const clean = first.replace(/[^\p{L}\p{N}' -]/gu, '').slice(0, 30)
  return clean.length >= 2 ? `El Puesto de ${clean}` : 'Mi Puesto'
}

/** The text «Copiar para Marketplace» puts on the clipboard: what a seller pastes in a group or a listing. */
export function marketplaceText(l: { title: string; price: number; mode: PuestoMode; ratePeriod?: RatePeriod }, url: string): string {
  const price = l.mode === 'pedido' ? `Desde $${l.price.toLocaleString('es-MX')}` : l.mode === 'rentar' ? `$${l.price.toLocaleString('es-MX')} por ${PERIOD_WORD[l.ratePeriod ?? 'dia']}` : `$${l.price.toLocaleString('es-MX')}`
  return `${l.title}\n${price}\n\nVe las fotos, pregunta y paga con tarjeta, transferencia o efectivo aquí:\n${url}`
}

/** «Compartir en WhatsApp»: the official share link, the text URL-encoded (never a raw interpolation). */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

/**
 * The public URL of ONE published listing — what the done screen shares (WhatsApp, «Copiar», the link field, the QR).
 * Daniel 2026-11-30: the ad is about one thing, so the buyer lands on that thing with its «Comprar», not on the shop.
 * `null` for an id that is not a product id, so a bad response never becomes a shared link.
 */
export function puestoListingUrl(origin: string, productId: unknown): string | null {
  if (typeof productId !== 'string' || !isLikelyListingId(productId)) return null
  return `${origin.replace(/\/+$/, '')}/mx/l/${productId}`
}

/** The public URL of a Puesto (its shop page) on the marketplace. */
export function puestoUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/+$/, '')}/s/${encodeURIComponent(slug)}`
}
