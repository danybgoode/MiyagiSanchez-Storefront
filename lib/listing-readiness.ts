/**
 * lib/listing-readiness.ts — THE answer to "can a buyer pay for this listing online?"
 *
 * Every product is either buyable online or «Solo catálogo» (buyers write to the merchant). Reported live
 * 2026-11-11 (miel-verduras, a promoter training): a product went live on a shop with no payment method, a buyer made
 * an offer, the seller accepted it, and nobody could pay. The rule existed — four times, and they had drifted:
 *   - `lib/checkout-viability.ts` `deriveCheckoutViability` (activation; knew about arranged delivery)
 *   - `lib/listing-status.ts` `checkCheckoutViability` (its owner-facts reader; v1-only Stripe)
 *   - `lib/seller-products.ts` `listingActivationBlock` (MCP; ignored arranged delivery and cash)
 *   - `lib/public-shop-commerce.ts` `shopAcceptsAnyPayment` (buyer surfaces; `configured` flags)
 * and `POST /api/sell/create` — the new-listing form — asked none of them. All of them now delegate here.
 *
 * Two fact readers, ONE rule (epic listing-readiness D2):
 *   - `ownerShopFacts` reads the seller's PRIVATE settings (a real 18-digit CLABE, a DiMo phone, cash at pickup) —
 *     for owner doors (create, activate, MCP, the readiness panel).
 *   - `publicShopFacts` reads the privacy-safe PUBLIC projection (`configured` flags, no coordinates) — for buyer
 *     surfaces. It cannot see delivery, so delivery is `unknown` there and does not block (price/market/claim are
 *     still decided by `resolveCommerceReadiness` and the claim checks).
 * Never read either from the Supabase mirror: it lags the Medusa seller (it has no bank-transfer config at all).
 *
 * Pure, next-free and SDK-free (client-importable) — unit-tested in `e2e/listing-readiness.spec.ts`.
 */

import { publicShopPaymentAvailability, stripeIsAvailable } from './public-shop-commerce'

/** Rails a buyer can pay on. `cash` counts ONLY for arranged delivery (cash at the meetup), like checkout. */
export interface PaymentFacts {
  readonly stripe: boolean
  readonly mercadopago: boolean
  readonly bankTransfer: boolean
  readonly dimo: boolean
  readonly cash: boolean
}

export interface DeliveryFacts {
  readonly liveShipping: boolean
  readonly localPickup: boolean
}

export interface ShopFacts {
  readonly payments: PaymentFacts
  /** `null` = not knowable from this view (the public projection carries no shipping). Never "none". */
  readonly delivery: DeliveryFacts | null
}

export type ReadinessMissing = 'payment' | 'delivery' | 'manual_payment'

export type ListingReadiness =
  | { readonly mode: 'online' }
  | { readonly mode: 'catalog'; readonly missing: readonly ReadinessMissing[] }

export type DeliveryMode = 'carrier' | 'arranged' | null | undefined

/** SPEI or cash at pickup — the only rails a COORDINATED sale (arranged product, service, rental) can be paid on. */
export function hasManualPayment(payments: PaymentFacts): boolean {
  return payments.bankTransfer || payments.cash
}


/** The shop can take a payment for an ordinary checkout (card, Mercado Pago, transfer or DiMo). Offers need this. */
export function canCollect(payments: PaymentFacts): boolean {
  return payments.stripe || payments.mercadopago || payments.bankTransfer || payments.dimo
}

/**
 * D1. A `product` sells online iff the shop can collect AND has a delivery path — or its delivery is arranged and the
 * shop takes a manual method (SPEI or cash). Every other listing type (service, inmueble, auto, event, digital…) is
 * contact- or flow-capable by design and is never «Solo catálogo» here.
 */
export function listingReadiness(input: {
  listingType: string | null | undefined
  deliveryMode: DeliveryMode
  shop: ShopFacts
  /**
   * coordinated-sales-readiness: does it carry a POSITIVE price? `false` = «precio a consultar» or a free event —
   * contact/RSVP, no checkout, never gated. `undefined` = not known at this door (MCP) — not gated either, so nothing
   * regresses where the price cannot be seen.
   */
  priced?: boolean
  /** The listing has an event block (`hasEventBlock` — a date or a venue; the backend's own predicate). */
  isEvent?: boolean
}): ListingReadiness {
  const type = input.listingType ?? 'product'
  if (type === 'service' || type === 'rental') return coordinatedTypeReadiness(type, input)
  if (type !== 'product') return { mode: 'online' }
  const { payments, delivery } = input.shop
  // An arranged product is a COORDINATED sale: with `shipping.arranged_only_enabled` on (production since 2026-09-22)
  // checkout drops carrier shipping and `start-checkout` refuses every non-manual rail (backend delivery-catalog.ts
  // `isCoordinatedListing`, start-checkout COORD_MESSAGE). So it sells ONLY on SPEI or cash — no fallthrough to the card
  // path. The 2026-07-11 "coexist" reading predates the flag; the fresh review + cross-family pass on PR 497 caught it.
  if (input.deliveryMode === 'arranged') {
    return hasManualPayment(payments) ? { mode: 'online' } : { mode: 'catalog', missing: ['manual_payment'] }
  }
  const hasDelivery = delivery === null || delivery.liveShipping || delivery.localPickup
  if (hasDelivery && canCollect(payments)) return { mode: 'online' }
  const missing: ReadinessMissing[] = []
  if (!hasDelivery) missing.push('delivery')
  if (!canCollect(payments)) missing.push('payment')
  return { mode: 'catalog', missing }
}

/**
 * A service or a rental (coordinated-sales-readiness, D1 Daniel 2026-11-16). Checkout (backend `isCoordinatedListing`)
 * takes only SPEI or cash for a plain service or a rental, and ANY rail for an event ticket (a service with an event
 * block). Only a positive price opens a checkout; anything else is contact/RSVP and never gated.
 */
function coordinatedTypeReadiness(
  type: 'service' | 'rental',
  input: { shop: ShopFacts; priced?: boolean; isEvent?: boolean },
): ListingReadiness {
  if (input.priced !== true) return { mode: 'online' }
  if (type === 'service' && input.isEvent === true) {
    return canCollect(input.shop.payments) ? { mode: 'online' } : { mode: 'catalog', missing: ['payment'] }
  }
  return hasManualPayment(input.shop.payments) ? { mode: 'online' } : { mode: 'catalog', missing: ['manual_payment'] }
}

/** The es-MX sentence a merchant sees for a catalog result; `null` when the listing sells online. */
export function readinessMessage(readiness: ListingReadiness): string | null {
  if (readiness.mode === 'online') return null
  if (readiness.missing.includes('manual_payment')) {
    return 'Para activar este anuncio configura al menos un método de pago manual (SPEI o efectivo): la entrega ' +
      'acordada, los servicios y las rentas se pagan así. Ve a Mi tienda → Configuración → Pagos.'
  }
  const parts: string[] = []
  if (readiness.missing.includes('delivery')) parts.push('una forma de entrega (envío a domicilio o recolección en mano)')
  if (readiness.missing.includes('payment')) parts.push('un método de pago (MercadoPago, Stripe, SPEI o DiMo)')
  return `Para activar este anuncio configura ${parts.join(' y ')}. Ve a Mi tienda → Configuración → Pagos y Envíos.`
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function digits(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\D/g, '') : ''
}

/**
 * Delivery from the `shipping` settings block — identical for the owner and the public view (the block is public).
 *
 * A US shop always delivers (us-board S3.1): its checkout offers `manual_carrier` — the maker ships with their own
 * carrier, shipping is in the price — with no origin address and no switch (backend `delivery-catalog.ts`). Asking a US
 * shop for Envia or pickup marked every one of its products «Solo catálogo» while checkout was ready to sell them.
 */
function deliveryFacts(shipping: Record<string, unknown>, market?: string | null): DeliveryFacts {
  const origin = objectValue(shipping.origin_address)
  return {
    liveShipping: market === 'us' || shipping.envia_enabled !== false &&
      !!(origin.street && origin.city && origin.postal_code && (origin.state_code || origin.state)),
    localPickup: !!shipping.local_pickup,
  }
}

/** Facts from the seller's PRIVATE metadata (owner-authenticated reads only). */
export function ownerShopFacts(metadata: Record<string, unknown> | null | undefined): ShopFacts {
  const meta = objectValue(metadata)
  const settings = objectValue(meta.settings)
  const shipping = objectValue(settings.shipping)
  const checkout = objectValue(settings.checkout)

  const { liveShipping, localPickup } = deliveryFacts(shipping, typeof meta.operating_market === 'string' ? meta.operating_market : null)

  // Inline (not lib/stripe's getShopStripe): that module loads the Stripe SDK, and this seam is client-importable.
  const stripe = objectValue(settings.stripe)
  // Either generation: the v1 owner keys (charges_enabled + account_id) OR the public rule, which also understands
  // US Accounts v2 — the owner copy used to know only v1, so a ready US seller read as "no payment".
  const stripeOk = stripe.enabled !== false && (
    !!(stripe.charges_enabled && stripe.account_id) || stripeIsAvailable(stripe)
  )
  const mp = objectValue(settings.mercadopago)
  const mercadopago = meta.mp_enabled !== false && mp.connected === true
  const bank = objectValue(checkout.bank_transfer)
  const bankTransfer = bank.enabled !== false && digits(bank.clabe).length === 18
  const dimoCfg = objectValue(checkout.dimo)
  const dimo = dimoCfg.enabled === true && digits(dimoCfg.phone).length >= 10
  // Mirrors the backend's sellerHasCash(): cash is paid at the pickup, so it needs pickup.
  const cash = localPickup && objectValue(checkout.cash_pickup).enabled !== false

  return {
    payments: { stripe: stripeOk, mercadopago, bankTransfer, dimo, cash },
    delivery: { liveShipping, localPickup },
  }
}

/**
 * Facts from the privacy-safe PUBLIC projection (buyer surfaces). The `shipping` block is public authored content
 * (backend toSellerShape allowlist), so delivery IS knowable here — computed exactly like the owner side (cross-family
 * review on PR 497: treating it as unknown let an offer through on a product checkout could not deliver).
 */
export function publicShopFacts(metadata: Record<string, unknown> | null | undefined, market?: string | null): ShopFacts {
  const p = publicShopPaymentAvailability(metadata)
  // The public projection carries `shipping` and `checkout.cash_pickup` (backend toSellerShape), so cash-at-pickup is
  // knowable here — needed for an arranged-delivery listing, which sells on SPEI OR cash. Same rule as the owner side.
  const settings = objectValue(objectValue(metadata).settings)
  const cash = !!objectValue(settings.shipping).local_pickup &&
    objectValue(objectValue(settings.checkout).cash_pickup).enabled !== false
  return {
    payments: { stripe: p.stripe, mercadopago: p.mercadopago, bankTransfer: p.bankTransfer, dimo: p.dimo, cash },
    // The public projection drops `operating_market` from the bag and carries it beside it, so the caller passes it.
    delivery: deliveryFacts(objectValue(settings.shipping), market ?? (objectValue(metadata).operating_market as string | undefined)),
  }
}

/** Machine code every owner door answers with, so the form can open the readiness panel (S2.1). */
export const LISTING_NOT_READY = 'LISTING_NOT_READY' as const

/**
 * The publish/activate decision (S1.2, D4): a listing that sells online goes live; a catalog one goes live only when
 * the merchant explicitly chose «Publicar como catálogo»; otherwise the refusal names what is missing.
 */
export function listingNotReadyRefusal(
  readiness: ListingReadiness,
  publishAsCatalog: boolean,
): { code: typeof LISTING_NOT_READY; error: string; missing: readonly ReadinessMissing[] } | null {
  if (readiness.mode === 'online' || publishAsCatalog) return null
  return { code: LISTING_NOT_READY, error: readinessMessage(readiness) ?? '', missing: readiness.missing }
}

/** Every surface's words for readiness, in one place (es-MX, polished — Daniel 2026-11-03). */
export const READINESS_COPY = {
  panelTitle: 'Antes de publicar',
  notReadyTitle: 'Tus clientes aún no podrán pagar en línea',
  missing: {
    payment: 'Cobro: activa al menos una forma de cobro',
    delivery: 'Entrega: activa envíos o recolección',
    manual_payment: 'Cobro manual: activa SPEI o efectivo (así se pagan la entrega acordada, los servicios y las rentas)',
  } satisfies Record<ReadinessMissing, string>,
  ready: { payment: 'Cobro', delivery: 'Entrega' },
  fixPayments: 'Activar cobros',
  publishAsCatalog: 'Publicar como catálogo',
  catalogHint: 'Tus clientes verán el producto y te escribirán para comprarlo. Cuando actives un cobro, se podrá pagar en línea sin que hagas nada más.',
  bannerTitle: 'Tu tienda aún no puede cobrar',
  bannerBody: 'Tus productos se ven, pero nadie puede pagarlos en línea. Activa una forma de cobro: con tu CLABE toma 2 minutos.',
  // The shop CAN collect, but a coordinated sale (entrega acordada) needs SPEI or cash and the shop has neither.
  bannerDeliveryTitle: 'Tus productos aún no se pueden comprar en línea',
  bannerDeliveryBody: 'Falta cómo entregarlos: activa envíos a domicilio o recolección en mano para que tus clientes puedan comprar.',
  bannerManualTitle: 'Algunos productos aún no se pueden pagar',
  bannerManualBody: 'Tus servicios, rentas y productos con entrega acordada solo se pagan por SPEI o en efectivo. Activa uno de los dos para venderlos en línea.',
  catalogBadge: 'Solo catálogo',
  catalogBadgeHint: 'Se ve en tu tienda; tus clientes te escriben para comprar.',
  sellerOffersBlocked: 'Activa cómo cobrar para aceptar ofertas: hoy nadie podría pagarte el precio acordado.',
  buyerOffersUnavailable: 'Esta tienda todavía no acepta pagos en línea. Escríbele para comprar.',
  offerCheckFailed: 'No pudimos revisar los pagos de esta tienda. Inténtalo en un momento.',
  guideLocked: 'Termina «Activa cómo cobrar» para ocultar esta guía: tus productos ya están a la vista.',
} as const

/** Where a merchant turns payments on. */
export const PAYMENTS_SETTINGS_PATH = '/shop/manage/settings/pagos'

/**
 * The seller panel's state (S2.2): a shop with LIVE products and no way to collect is shown the banner, its product
 * listings carry «Solo catálogo», and the setup guide's payments step cannot be hidden. A shop with nothing live is
 * just early — no alarm.
 */
export function shopCatalogOnly(input: {
  shop: ShopFacts
  listings: ReadonlyArray<{ listing_type?: string | null; status?: string | null; delivery_mode?: DeliveryMode; priced?: boolean; is_event?: boolean }>
}): ReadinessMissing | null {
  // Per LISTING with the one rule (review on PR 497): a cash-at-pickup shop selling an arranged product CAN collect for
  // it, and a card shop's arranged product cannot — a shop-wide "can collect?" got both wrong. Returns WHAT is missing
  // (the banner names it — cross-family review: a card shop with no delivery was told to turn on SPEI), or `null`.
  const missing = new Set<ReadinessMissing>()
  for (const l of input.listings) {
    if (l.status !== 'active') continue
    const r = listingReadiness({ listingType: l.listing_type, deliveryMode: l.delivery_mode, shop: input.shop, priced: l.priced, isEvent: l.is_event })
    if (r.mode === 'catalog') r.missing.forEach((m) => missing.add(m))
  }
  // The most fundamental gap first: no way to collect at all, then delivery, then a manual method for arranged sales.
  for (const m of ['payment', 'delivery', 'manual_payment'] as const) if (missing.has(m)) return m
  return null
}

/** Read a listing's delivery mode from its product metadata (`carrier` | `arranged`, anything else = unset). */
export function deliveryModeOf(metadata: unknown): DeliveryMode {
  const mode = metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>).delivery_mode : null
  return mode === 'arranged' || mode === 'carrier' ? mode : null
}

/**
 * Can a checkout for THIS listing finish on this shop? — the offer decision (D5), shared by the server gate
 * (`lib/shop-collect.ts`) and the PDP's «Hacer oferta», so the button never promises what the server refuses.
 * Products: the one rule. Services/rentals: coordinated, manual only. Other types: any rail.
 */
export function listingCanBePaid(input: {
  listingType: string | null | undefined
  deliveryMode: DeliveryMode
  shop: ShopFacts
  priced?: boolean
  isEvent?: boolean
}): boolean {
  const type = input.listingType ?? 'product'
  // Products, services and rentals: the ONE rule (with price + event). Other types (auto, inmueble, digital…) only
  // need a shop that can collect.
  // A PAYMENT always has a positive amount — an offer on a «precio a consultar» service becomes a priced deal — so this
  // asks the rule as priced. Only the PUBLISH gate leaves an unpriced listing ungated (codex review, PR 505).
  if (type === 'product' || type === 'service' || type === 'rental') return listingReadiness({ ...input, priced: true }).mode === 'online'
  return canCollect(input.shop.payments)
}
