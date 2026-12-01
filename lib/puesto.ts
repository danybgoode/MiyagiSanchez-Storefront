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
 */

import type { CategoryKey } from './types'

/** Live listings a Puesto may have at once. The 16th is where the Tienda prompt appears. */
export const PUESTO_LISTING_CAP = 15

export type PuestoMode = 'vender' | 'rentar' | 'pedido'
export const PUESTO_MODES: readonly PuestoMode[] = ['vender', 'rentar', 'pedido']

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
]
const EXAMPLES_ORDER: readonly PuestoExample[] = [
  { label: 'Piñatas', text: 'Hago piñatas sobre pedido, desde $180, de estrella, torito o del personaje que quieras' },
  { label: 'Pasteles', text: 'Hago pasteles y postres por pedido para fiestas, con entrega en la colonia' },
  { label: 'Tejido', text: 'Tejo amigurumis, gorros y cobijas a mano, sobre pedido' },
]
const EXAMPLES_SELL: readonly PuestoExample[] = [
  { label: 'Mudanza', text: 'Me mudo y vendo sala, comedor, refri, bici y lo que no cabe en el camión' },
  { label: 'Ropa', text: 'Vendo ropa que ya no me pongo, tallas M y L, algunas con etiqueta' },
  { label: 'Ejercicio', text: 'Vendo mi caminadora, unas pesas y una bici fija, casi nuevas' },
]
const EXAMPLES_SPORTS: readonly PuestoExample[] = [
  { label: 'Caminadora', text: 'Vendo mi caminadora plegable, casi nueva, y unas pesas' },
  { label: 'Bici', text: 'Vendo mi bici de montaña rodada 29, la usé dos veces' },
  { label: 'Gimnasio en casa', text: 'Vendo banco, barra, discos y mancuernas del gimnasio de la casa' },
]
const EXAMPLES_HOME: readonly PuestoExample[] = [
  { label: 'Tiliches', text: 'Vendo lo del cuarto de los tiliches: lámparas, sillas, un horno y juguetes' },
  { label: 'Mudanza', text: 'Me mudo y vendo sala, comedor, refri, bici y lo que no cabe en el camión' },
  { label: 'Cocina', text: 'Vendo trastes, una batidora y un horno de microondas casi sin uso' },
]
const EXAMPLES_CLOSET: readonly PuestoExample[] = [
  { label: 'Ropa', text: 'Vendo ropa que ya no me pongo, tallas M y L, algunas con etiqueta' },
  { label: 'Vestido de XV', text: 'Vendo mi vestido de XV color rosa, talla 7, usado una noche' },
  { label: 'Tenis', text: 'Vendo tenis de marca casi nuevos, del 26 y 27' },
]

/** The chips for a card: by its category first, then by what the card does. */
export function examplesFor(preset: CardPreset): readonly PuestoExample[] {
  if (preset.mode === 'rentar') return EXAMPLES_RENT
  if (preset.mode === 'pedido') return EXAMPLES_ORDER
  if (preset.category === 'deportes') return EXAMPLES_SPORTS
  if (preset.category === 'moda') return EXAMPLES_CLOSET
  if (preset.category === 'hogar') return EXAMPLES_HOME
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
