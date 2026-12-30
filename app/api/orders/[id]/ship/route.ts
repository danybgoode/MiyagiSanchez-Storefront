/**
 * POST /api/orders/[id]/ship
 *
 * For Medusa orders (order_*): thin proxy to the Medusa backend's
 * POST /store/sellers/me/orders/:id/ship endpoint. All Envia logic
 * and Medusa fulfillment workflows live there (Medusa-first).
 *
 * For legacy Supabase orders: unchanged direct Envia path.
 *
 * Body:
 *   weightGrams  number   — Package weight in grams
 *   dimensions?  { lengthCm, widthCm, heightCm }
 *
 * Note: rateId is no longer required in the body for Medusa orders.
 * It is read from order.metadata.shipping_rate_id (set at checkout time).
 */
import { NextRequest, NextResponse } from 'next/server'
import { currentUser, auth } from '@clerk/nextjs/server'
import { db } from '@/lib/supabase'
import { createShipment, quoteShipments, type EnviaAddress } from '@/lib/envia'
import { isEnabled } from '@/lib/flags'
import { enviaKillGate, ENVIA_LABEL_DISABLED_MESSAGE, ENVIA_ARRANGED_DELIVERY_MESSAGE } from '@/lib/envia-killswitch'
import { hasEnviaGrant } from '@/lib/envia-grant'
import { toEnviaStateCode } from '@/lib/mx-locations'
import { sendOrderShipped } from '@/lib/email'
import { dispatchToBuyer } from '@/lib/notifications/dispatch'
import { buildBuyerMessage } from '@/lib/notifications/buyer-messages'
import { resolveBuyerClerkId } from '@/lib/order-buyer'
import { tg } from '@/lib/telegram'
import { setEmailMarketFromCurrency } from '@/lib/email-market'
import { activeShopHeader } from '@/lib/active-shop'

const MEDUSA_BASE    = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''
const SITE_URL       = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://miyagisanchez.com'

// ── POST /api/orders/[id]/ship ────────────────────────────────────────────────

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  let body: {
    rateId?: string              // legacy only — Medusa orders use order metadata
    weightGrams?: number
    dimensions?: { lengthCm: number; widthCm: number; heightCm: number }
  }
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
  }

  if (!body.weightGrams) return NextResponse.json({ error: 'weightGrams requerido.' }, { status: 400 })

  // ── Medusa order path (Phase B) ───────────────────────────────────────────
  // No FE-level Envía gate here — the backend ship route independently
  // enforces the platform kill-switch + comp-grant (Sprint 2:
  // seller.metadata.envia_grant) and returns a 422 with
  // ENVIA_LABEL_DISABLED_MESSAGE when blocked, which this proxy relays as-is
  // below. Gating here too would need a second, redundant grant lookup and
  // risks a stale FE-side decision diverging from the backend's real one.
  if (id.startsWith('order_')) {
    const { getToken } = await auth()
    const clerkJwt = await getToken()
    if (!clerkJwt) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

    const upstream = await fetch(`${MEDUSA_BASE}/store/sellers/me/orders/${id}/ship`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-publishable-api-key': MEDUSA_PUB_KEY,
        Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()),
      },
      body: JSON.stringify({
        weightGrams: body.weightGrams,
        ...(body.dimensions ? { dimensions: body.dimensions } : {}),
      }),
    }).catch(e => {
      console.error('[ship] backend unreachable:', e)
      return null
    })

    if (!upstream) {
      return NextResponse.json({ error: 'No se pudo conectar con el servidor. Intenta de nuevo.' }, { status: 502 })
    }

    const data = await upstream.json().catch(() => null) as Record<string, unknown> | null
    if (!upstream.ok) {
      return NextResponse.json(
        { error: (data?.message as string | undefined) ?? 'Error al generar etiqueta.' },
        { status: upstream.status },
      )
    }

    // Fire email + Telegram (backend handles commerce; Next.js handles notifications)
    const trackingNumber = data?.trackingNumber as string | null ?? null
    const carrier        = data?.carrier as string ?? 'envia'

    // Fetch minimal order info for notifications
    try {
      const orderRes = await fetch(`${MEDUSA_BASE}/store/sellers/me/orders/${id}`, {
        headers: { 'x-publishable-api-key': MEDUSA_PUB_KEY, Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) },
      })
      if (orderRes.ok) {
        const { order } = await orderRes.json() as { order: Record<string, unknown> }
        setEmailMarketFromCurrency(order.currency as string | null | undefined)
        const buyerEmail = (order.buyer_email as string | null) ?? null
        const buyerName  = (order.buyer_name as string | null) ?? null
        const listingTitle = ((order.marketplace_listings as Record<string, unknown> | null)?.title as string) ?? 'Producto'
        const shopName   = ((order.marketplace_shops as Record<string, unknown> | null)?.name as string) ?? 'Mi tienda'

        if (buyerEmail) {
          // Buyer pref gating (buyer-notifications-money-path S1) — flag-gated
          // read of the now-resolved buyer_clerk_user_id (normalizeMedusaOrder,
          // S1.1). Flag defaults ON; it's OFF only after a deliberate admin flip.
          // Either the flag is off, or the buyer id itself is null (guest order,
          // or a pre-S1.1 order) — either way this resolves to dispatchToBuyer's
          // existing guest fall-through, which sends the email as today.
          const buyerMoneypathEnabled = await isEnabled('notifications.buyer_moneypath_enabled')
          const buyerClerkId = resolveBuyerClerkId((order.buyer_clerk_user_id as string | null) ?? null, buyerMoneypathEnabled)
          const msg = buildBuyerMessage('order_shipped', { listingTitle, url: `${SITE_URL}/account/orders/${id}` })
          void dispatchToBuyer(
            { clerkUserId: buyerClerkId, email: buyerEmail },
            {
              group: 'buyer.envios',
              email: to =>
                sendOrderShipped({
                  buyerEmail: to,
                  buyerName,
                  listingTitle,
                  orderUrl: `${SITE_URL}/account/orders/${id}`,
                  carrier,
                  trackingNumber,
                  estimatedDelivery: (data?.estimatedDeliveryDate as string | null) ?? null,
                  shopName,
                }),
              push: msg.push,
              telegram: msg.telegram,
            },
          )
        }

        tg.alert(`📦 Pedido enviado — ${listingTitle}\nGuía: ${trackingNumber ?? 'sin guía'}\nComprador: ${buyerEmail}`)
      }
    } catch (e) {
      console.error('[ship] notification fetch failed (non-fatal):', e)
    }

    return NextResponse.json(data)
  }

  // ── Legacy Supabase order path (unchanged) ────────────────────────────────
  if (!body.rateId) return NextResponse.json({ error: 'rateId requerido.' }, { status: 400 })

  const { data: order } = await db
    .from('marketplace_orders')
    .select(`
      id, status, currency, shipping_address, buyer_name, buyer_email, buyer_clerk_user_id,
      marketplace_shops!inner(id, clerk_user_id, name, metadata),
      marketplace_listings!inner(id, title)
    `)
    .eq('id', id)
    .maybeSingle()

  if (!order) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })
  setEmailMarketFromCurrency(order.currency)

  const shop    = order.marketplace_shops as unknown as { id: string; clerk_user_id: string | null; name: string; metadata: Record<string, unknown> | null }
  const listing = order.marketplace_listings as unknown as { id: string; title: string }

  if (shop.clerk_user_id !== user.id) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 403 })
  }

  if (!['paid', 'processing'].includes(order.status)) {
    return NextResponse.json({ error: `No se puede enviar un pedido en estado "${order.status}".` }, { status: 422 })
  }

  const shopMeta = (shop.metadata ?? {}) as Record<string, unknown>

  // Platform Envía kill-switch (shipping.envia_enabled, default OFF / fail-open),
  // widened by a per-seller comp grant (Sprint 2: seller.metadata.envia_grant —
  // resolved via shop.metadata.medusa_seller_id, an internal read since the
  // grant is not mirrored into Supabase). This legacy path calls
  // lib/envia.ts createShipment directly — this IS the real enforcement here.
  const sellerGranted = await hasEnviaGrant(shopMeta.medusa_seller_id as string | undefined)
  if (enviaKillGate({ enviaEnabled: await isEnabled('shipping.envia_enabled'), sellerGranted }).blocked) {
    return NextResponse.json({ error: ENVIA_LABEL_DISABLED_MESSAGE }, { status: 422 })
  }

  const shippingAddress = (order.shipping_address ?? {}) as Record<string, string>
  const buyerName       = order.buyer_name ?? null
  const buyerEmail      = order.buyer_email ?? null
  const listingTitle    = listing.title
  const shopName        = shop.name

  const shopSettings  = (shopMeta.settings ?? {}) as Record<string, unknown>
  const shippingSettings = (shopSettings.shipping ?? {}) as Record<string, unknown>
  const originRaw     = shippingSettings.origin_address as Record<string, string> | undefined

  if (!originRaw?.postal_code) {
    return NextResponse.json({ error: 'Configura la dirección de origen en Ajustes.', code: 'MISSING_ORIGIN_ADDRESS' }, { status: 422 })
  }
  if (!shippingAddress.postal_code && !shippingAddress.postalCode) {
    return NextResponse.json({ error: 'Este pedido no tiene dirección de entrega.', code: 'MISSING_SHIPPING_ADDRESS' }, { status: 422 })
  }

  const origin: EnviaAddress = {
    name:       originRaw.name ?? shopName,
    street:     originRaw.street ?? '',
    number:     originRaw.number,
    district:   originRaw.colonia,
    city:       originRaw.city ?? '',
    state:      toEnviaStateCode(originRaw.state_code ?? originRaw.state ?? ''),
    country:    'MX',
    postalCode: originRaw.postal_code,
  }
  const destination: EnviaAddress = {
    name:       buyerName ?? shippingAddress.name ?? 'Comprador',
    street:     shippingAddress.street ?? shippingAddress.line1 ?? '',
    district:   shippingAddress.colonia ?? shippingAddress.line2,
    city:       shippingAddress.city ?? '',
    state:      toEnviaStateCode(shippingAddress.state_code ?? shippingAddress.state ?? ''),
    country:    'MX',
    postalCode: shippingAddress.postal_code ?? shippingAddress.postalCode ?? '',
    email:      buyerEmail ?? undefined,
  }

  const weightKg = body.weightGrams / 1000
  const pkg = {
    content:    listingTitle.slice(0, 80),
    weight:     Math.max(0.1, weightKg),
    dimensions: body.dimensions
      ? { length: body.dimensions.lengthCm, width: body.dimensions.widthCm, height: body.dimensions.heightCm }
      : { length: 20, width: 15, height: 10 },
  }

  let shipment
  try {
    shipment = await createShipment({ origin, destination, packages: [pkg], rateId: body.rateId, reference: id })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[envia] createShipment failed:', msg)
    return NextResponse.json({ error: `Error al generar etiqueta: ${msg}` }, { status: 502 })
  }

  const { data: shipmentRow } = await db
    .from('marketplace_shipments')
    .insert({
      order_id:                id,
      carrier:                 shipment.carrier || 'envia',
      tracking_number:         shipment.trackingNumber,
      label_url:               shipment.labelUrl,
      envia_shipment_id:       shipment.enviaShipmentId,
      envia_rate_id:           body.rateId,
      status:                  'label_created',
      estimated_delivery_date: shipment.estimatedDeliveryDate ?? null,
      weight_grams:            body.weightGrams,
      metadata:                { raw: shipment.raw },
    })
    .select('id')
    .single()

  await db.from('marketplace_orders')
    .update({ status: 'shipped', updated_at: new Date().toISOString() })
    .eq('id', id)

  if (buyerEmail) {
    // Buyer "Envíos" event — gated by the buyer's prefs (guest → email as today).
    const msg = buildBuyerMessage('order_shipped', { listingTitle, url: `${SITE_URL}/account/orders/${id}` })
    void dispatchToBuyer(
      { clerkUserId: order.buyer_clerk_user_id ?? null, email: buyerEmail },
      {
        group: 'buyer.envios',
        email: to =>
          sendOrderShipped({
            buyerEmail: to,
            buyerName,
            listingTitle,
            orderUrl: `${SITE_URL}/account/orders/${id}`,
            carrier: shipment.carrier,
            trackingNumber: shipment.trackingNumber,
            estimatedDelivery: shipment.estimatedDeliveryDate,
            shopName,
          }),
        push: msg.push,
        telegram: msg.telegram,
      },
    )
  }

  tg.alert(`📦 Pedido enviado — ${listingTitle}\nGuía: ${shipment.trackingNumber ?? 'sin guía'}\nComprador: ${buyerEmail}`)

  return NextResponse.json({
    shipmentId: shipmentRow?.id,
    trackingNumber: shipment.trackingNumber,
    labelUrl: shipment.labelUrl,
    carrier: shipment.carrier,
    estimatedDeliveryDate: shipment.estimatedDeliveryDate,
  })
}

// ── GET /api/orders/[id]/ship  (quote rates for existing order) ───────────────

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  const sp = new URL(req.url).searchParams
  const weightGrams = Number(sp.get('weightGrams') ?? '500')
  const lengthCm    = Number(sp.get('lengthCm') ?? '20')
  const widthCm     = Number(sp.get('widthCm')  ?? '15')
  const heightCm    = Number(sp.get('heightCm') ?? '10')

  let shippingAddress: Record<string, string>
  let buyerName: string | null
  let listingTitle: string
  let originRaw: Record<string, string> | undefined
  let shopName: string
  // Both branches below feed into the SAME quoteShipments() call further down
  // (this route calls lib/envia.ts directly, unlike the POST proxy) — so both
  // must resolve the comp grant (Sprint 2: seller.metadata.envia_grant) before
  // the single combined gate check that follows the if/else.
  let sellerGranted = false

  if (id.startsWith('order_')) {
    const { getToken } = await auth()
    const clerkJwt = await getToken()
    if (!clerkJwt) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

    const [orderRes, sellerRes] = await Promise.all([
      fetch(`${MEDUSA_BASE}/store/sellers/me/orders/${id}`, {
        headers: { 'x-publishable-api-key': MEDUSA_PUB_KEY, Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) },
      }),
      fetch(`${MEDUSA_BASE}/store/sellers/me`, {
        headers: { 'x-publishable-api-key': MEDUSA_PUB_KEY, Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) },
      }),
    ])
    if (!orderRes.ok) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })

    const { order } = await orderRes.json() as { order: Record<string, unknown> }
    const seller = sellerRes.ok ? ((await sellerRes.json()) as { seller?: Record<string, unknown> }).seller : null
    const listings = order.marketplace_listings as Record<string, unknown> | null

    shippingAddress = (order.shipping_address as Record<string, string>) ?? {}
    buyerName       = (order.buyer_name as string | null) ?? null
    listingTitle    = (listings?.title as string) ?? 'Producto'
    shopName        = ((order.marketplace_shops as Record<string, unknown> | null)?.name as string) ?? 'Mi tienda'

    const sellerMeta     = ((seller?.metadata ?? {}) as Record<string, unknown>)
    const sellerSettings = (sellerMeta.settings ?? {}) as Record<string, unknown>
    const shippingSettings = (sellerSettings.shipping ?? {}) as Record<string, unknown>
    originRaw = shippingSettings.origin_address as Record<string, string> | undefined
    // /store/sellers/me already returns the full seller record — its metadata
    // carries envia_grant directly, no extra call needed (unlike the legacy
    // branch below, which only has the Supabase shop mirror on hand).
    sellerGranted = Boolean(sellerMeta.envia_grant)
  } else {
    const { data: order } = await db
      .from('marketplace_orders')
      .select('id, shipping_address, buyer_name, marketplace_shops!inner(id, clerk_user_id, name, metadata), marketplace_listings!inner(title)')
      .eq('id', id)
      .maybeSingle()

    if (!order) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })

    const shop = order.marketplace_shops as unknown as { clerk_user_id: string | null; name: string; metadata: Record<string, unknown> | null }
    if (shop.clerk_user_id !== user.id) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 403 })
    }

    shippingAddress = (order.shipping_address ?? {}) as Record<string, string>
    buyerName       = order.buyer_name ?? null
    shopName        = shop.name
    listingTitle    = (order.marketplace_listings as unknown as { title: string }).title

    const shopMeta      = (shop.metadata ?? {}) as Record<string, unknown>
    const shopSettings  = (shopMeta.settings ?? {}) as Record<string, unknown>
    const shippingSettings = (shopSettings.shipping ?? {}) as Record<string, unknown>
    originRaw = shippingSettings.origin_address as Record<string, string> | undefined
    sellerGranted = await hasEnviaGrant(shopMeta.medusa_seller_id as string | undefined)
  }

  // Platform Envía kill-switch — re-quoting an existing order's rates calls
  // lib/envia.ts quoteShipments directly, so short-circuit to the graceful
  // empty result (mirrors the checkout rates fallback) when neither the
  // platform flag nor a per-seller comp grant (Sprint 2) applies.
  if (enviaKillGate({ enviaEnabled: await isEnabled('shipping.envia_enabled'), sellerGranted }).blocked) {
    return NextResponse.json({ rates: [], message: ENVIA_ARRANGED_DELIVERY_MESSAGE })
  }

  if (!originRaw?.postal_code) {
    return NextResponse.json({ error: 'Configura la dirección de origen en Ajustes.', code: 'MISSING_ORIGIN_ADDRESS' }, { status: 422 })
  }
  if (!shippingAddress.postal_code && !shippingAddress.postalCode) {
    return NextResponse.json({ error: 'El pedido no tiene dirección de entrega.', code: 'MISSING_SHIPPING_ADDRESS' }, { status: 422 })
  }

  const origin: EnviaAddress = {
    name: originRaw.name ?? shopName,
    street: originRaw.street ?? '',
    city: originRaw.city ?? '',
    state: toEnviaStateCode(originRaw.state_code ?? originRaw.state ?? ''),
    country: 'MX',
    postalCode: originRaw.postal_code,
  }
  const destination: EnviaAddress = {
    name: buyerName ?? shippingAddress.name ?? 'Comprador',
    street: shippingAddress.street ?? shippingAddress.line1 ?? '',
    city: shippingAddress.city ?? '',
    state: toEnviaStateCode(shippingAddress.state_code ?? shippingAddress.state ?? ''),
    country: 'MX',
    postalCode: shippingAddress.postal_code ?? shippingAddress.postalCode ?? '',
  }

  try {
    const rates = await quoteShipments({
      origin,
      destination,
      packages: [{ content: listingTitle.slice(0, 80), weight: Math.max(0.1, weightGrams / 1000), dimensions: { length: lengthCm, width: widthCm, height: heightCm } }],
    })
    return NextResponse.json({ rates })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: `Error al cotizar: ${msg}` }, { status: 502 })
  }
}
