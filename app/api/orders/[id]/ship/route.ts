/**
 * POST /api/orders/[id]/ship
 *
 * For Medusa orders (order_*): thin proxy to the Medusa backend's
 * POST /store/sellers/me/orders/:id/ship endpoint. All Envia logic
 * and Medusa fulfillment workflows live there (Medusa-first).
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
import { quoteShipments, type EnviaAddress } from '@/lib/envia'
import { buyerOrderPath } from '@/lib/order-link'
import { isEnabled } from '@/lib/flags'
import { enviaKillGate, ENVIA_ARRANGED_DELIVERY_MESSAGE } from '@/lib/envia-killswitch'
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
    weightGrams?: number
    dimensions?: { lengthCm: number; widthCm: number; heightCm: number }
  }
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
  }

  if (!body.weightGrams) return NextResponse.json({ error: 'weightGrams requerido.' }, { status: 400 })

  // No FE-level Envía gate here — the backend ship route independently
  // enforces the platform kill-switch + comp-grant (Sprint 2:
  // seller.metadata.envia_grant) and returns a 422 with
  // ENVIA_LABEL_DISABLED_MESSAGE when blocked, which this proxy relays as-is
  // below. Gating here too would need a second, redundant grant lookup and
  // risks a stale FE-side decision diverging from the backend's real one.
  if (!id.startsWith('order_')) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })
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
        const msg = buildBuyerMessage('order_shipped', { listingTitle, url: `${SITE_URL}${buyerOrderPath(id, (order.buyer_clerk_user_id as string | null) ?? null)}` })
        void dispatchToBuyer(
          { clerkUserId: buyerClerkId, email: buyerEmail },
          {
            group: 'buyer.envios',
            email: to =>
              sendOrderShipped({
                buyerEmail: to,
                buyerName,
                listingTitle,
                orderUrl: `${SITE_URL}${buyerOrderPath(id, (order.buyer_clerk_user_id as string | null) ?? null)}`,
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

  if (!id.startsWith('order_')) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })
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

  const shippingAddress = (order.shipping_address as Record<string, string>) ?? {}
  const buyerName       = (order.buyer_name as string | null) ?? null
  const listingTitle    = (listings?.title as string) ?? 'Producto'
  const shopName        = ((order.marketplace_shops as Record<string, unknown> | null)?.name as string) ?? 'Mi tienda'

  const sellerMeta     = ((seller?.metadata ?? {}) as Record<string, unknown>)
  const sellerSettings = (sellerMeta.settings ?? {}) as Record<string, unknown>
  const shippingSettings = (sellerSettings.shipping ?? {}) as Record<string, unknown>
  const originRaw = shippingSettings.origin_address as Record<string, string> | undefined
  // /store/sellers/me already returns the full seller record — its metadata
  // carries envia_grant directly, no extra call needed (unlike the legacy
  // branch below, which only has the Supabase shop mirror on hand).
  const sellerGranted = Boolean(sellerMeta.envia_grant)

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
