/**
 * POST /api/orders/[id]/ship-manual
 *
 * Seller enters carrier + tracking number manually (no Envia label).
 * Transitions order → shipped and notifies buyer.
 *
 * Body:
 *   carrier        string  — e.g. 'dhl', 'fedex', 'estafeta', 'otro'
 *   trackingNumber string  — waybill/guía number
 *   carrierLabel?  string  — human-readable carrier name (for 'otro')
 */
import { NextRequest, NextResponse } from 'next/server'
import { currentUser, auth } from '@clerk/nextjs/server'
import { sendOrderShipped } from '@/lib/email'
import { dispatchToBuyer } from '@/lib/notifications/dispatch'
import { buildBuyerMessage } from '@/lib/notifications/buyer-messages'
import { tg } from '@/lib/telegram'
import { canSellerShip, SHIP_BLOCKED_REASON } from '@/lib/manual-payment-state'
import { buyerOrderPath } from '@/lib/order-link'
import { isEnabled } from '@/lib/flags'
import { resolveBuyerClerkId } from '@/lib/order-buyer'
import { setEmailMarketFromCurrency } from '@/lib/email-market'
import { activeShopHeader } from '@/lib/active-shop'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  let body: { carrier?: string; trackingNumber?: string; carrierLabel?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
  }

  if (!body.carrier) return NextResponse.json({ error: 'carrier requerido.' }, { status: 400 })
  // Capture the narrowed carrier — control-flow narrowing of body.carrier doesn't
  // persist into the dispatchToBuyer email closures below.
  const carrier = body.carrier

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://miyagisanchez.com'
  let listingTitle = 'tu pedido'
  let shopName = 'Miyagi Sánchez'
  let buyerEmail: string | null = null
  let buyerName: string | null = null
  // Buyer Clerk id for pref gating — resolved below in each branch;
  // dispatchToBuyer's guest fall-through sends the email as today when null.
  let buyerClerkId: string | null = null
  let buyerAccount: string | null = null // decides the link; buyerClerkId only decides the push

  if (!id.startsWith('order_')) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })
  const { getToken } = await auth()
  const clerkJwt = await getToken()
  const buyerMoneypathEnabled = await isEnabled('notifications.buyer_moneypath_enabled')

  // Fetch order from Medusa to get buyer info for email
  try {
    const orderRes = await fetch(`${MEDUSA_BASE}/store/sellers/me/orders/${id}`, {
      headers: {
        'x-publishable-api-key': MEDUSA_PUB_KEY,
        ...(clerkJwt ? { Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) } : {}),
      },
    })
    if (orderRes.ok) {
      const { order } = await orderRes.json() as { order: { buyer_email?: string; buyer_name?: string; buyer_clerk_user_id?: string | null; payment_method?: string | null; payment_received?: boolean; marketplace_listings?: { title?: string }; marketplace_shops?: { name?: string }; currency?: string | null } }
      // Courtesy fail-fast (S2.2): block shipping an unpaid manual order before the
      // PATCH round-trip. The backend PATCH gate is the authoritative enforcement.
      if (!canSellerShip(order)) {
        return NextResponse.json({ error: SHIP_BLOCKED_REASON }, { status: 422 })
      }
      setEmailMarketFromCurrency(order.currency)
      buyerEmail = order.buyer_email ?? null
      buyerName = order.buyer_name ?? null
      buyerAccount = order.buyer_clerk_user_id ?? null
      buyerClerkId = resolveBuyerClerkId(order.buyer_clerk_user_id ?? null, buyerMoneypathEnabled)
      listingTitle = order.marketplace_listings?.title ?? listingTitle
      shopName = order.marketplace_shops?.name ?? shopName
    }
  } catch { /* use defaults */ }

  // Update fulfillment in Medusa — auth enforced by backend
  const medusaRes = await fetch(`${MEDUSA_BASE}/store/sellers/me/orders/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'x-publishable-api-key': MEDUSA_PUB_KEY,
      ...(clerkJwt ? { Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) } : {}),
    },
    body: JSON.stringify({
      status: 'shipped',
      carrier: body.carrier,
      tracking_number: body.trackingNumber,
    }),
  })

  if (!medusaRes.ok) {
    const err = await medusaRes.json().catch(() => ({})) as { message?: string }
    return NextResponse.json({ error: err.message ?? 'Error al registrar el envío.' }, { status: medusaRes.status })
  }

  if (buyerEmail) {
    const msg = buildBuyerMessage('order_shipped', { listingTitle, url: `${siteUrl}${buyerOrderPath(id, buyerAccount)}` })
    void dispatchToBuyer(
      { clerkUserId: buyerClerkId, email: buyerEmail },
      {
        group: 'buyer.envios',
        email: to =>
          sendOrderShipped({
            buyerEmail: to,
            buyerName,
            listingTitle,
            orderUrl: `${siteUrl}${buyerOrderPath(id, buyerAccount)}`,
            carrier: body.carrierLabel ?? carrier,
            trackingNumber: body.trackingNumber ?? null,
            estimatedDelivery: null,
            shopName,
          }),
        push: msg.push,
        telegram: msg.telegram,
      },
    )
  }

  tg.alert(`📦 Envío manual — ${listingTitle}\nGuía: ${body.trackingNumber ?? 'sin guía'} (${body.carrier})\nComprador: ${buyerEmail ?? '?'}`)
  return NextResponse.json({ status: 'shipped' })
}
