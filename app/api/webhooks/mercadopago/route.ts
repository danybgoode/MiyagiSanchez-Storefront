/**
 * MercadoPago IPN webhook — handles payment.created / payment.updated notifications.
 *
 * MP sends two notification formats:
 *   v2: POST body  { type: "payment", data: { id: "123" }, action: "payment.created" }
 *   v1: GET/POST   ?topic=payment&id=123   (also supported as fallback)
 *
 * MP repeats its notices. Completing a cart twice returns the same order, and `announceSale` tells people once.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/supabase'
import { getMpPayment, getMpPreapproval } from '@/lib/mercadopago'
import {
  sendSaleCompletedToSeller,
  sendOrderConfirmedToBuyer,
  getSellerEmail,
} from '@/lib/email'
import { formatOfferAmount } from '@/lib/offers'
import { markListingPurchased } from '@/lib/offer-state'
import { deliverOrderWebhook } from '@/lib/ucp/webhooks'
import { tg } from '@/lib/telegram'
import { announceSale } from '@/lib/announce-sale'
import { completeCart } from '@/lib/complete-cart'
import { emailMoney } from '@/lib/email-market'
import { handlePrintAdPaid } from '@/lib/print-server'
import { issuePaidTicketsForOrder } from '@/lib/paid-event-tickets'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''
const MEDUSA_INTERNAL_SECRET = process.env.MEDUSA_INTERNAL_SECRET ?? ''

/** Tell Medusa which MP payment covers this cart, so completing it authorizes. */
async function authorizeCartWithMp(cartId: string, mpPaymentId: string): Promise<boolean> {
  try {
    const res = await fetch(`${MEDUSA_BASE}/store/carts/${cartId}/mp-authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-publishable-api-key': MEDUSA_PUB_KEY },
      body: JSON.stringify({ mp_payment_id: mpPaymentId }),
    })
    if (!res.ok) console.error('[mp webhook] mp-authorize failed:', cartId, await res.json().catch(() => ({})))
    return res.ok
  } catch (e) {
    console.error('[mp webhook] mp-authorize error:', cartId, e)
    return false
  }
}

function alertPaidWithoutOrder(cartId: string) {
  // The reconcile job finishes the cart and announces the sale then.
  tg.alert(`⚠️ Pago de Mercado Pago sin pedido (carrito ${cartId}). La revisión automática lo reintenta en 30 minutos.`)
}

/**
 * Marketplace MP payment (funds in the seller's account). The backend verifies
 * with the seller's token + patches the session; we then complete + mirror.
 */
async function handleMarketplaceMpPayment(sellerId: string, paymentId: string) {
  let ipn: {
    status: string
    cart_id?: string | null
    amount_cents?: number
    currency?: string
    buyer_email?: string | null
    buyer_name?: string | null
    metadata?: Record<string, unknown>
  } | null = null

  try {
    const res = await fetch(`${MEDUSA_BASE}/store/payments/mp-ipn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-publishable-api-key': MEDUSA_PUB_KEY,
        'x-internal-secret': MEDUSA_INTERNAL_SECRET,
      },
      body: JSON.stringify({ seller_id: sellerId, payment_id: paymentId }),
    })
    if (!res.ok) {
      console.error('[mp webhook] mp-ipn failed:', await res.json().catch(() => ({})))
      return
    }
    ipn = await res.json()
  } catch (e) {
    console.error('[mp webhook] mp-ipn error:', e)
    return
  }

  if (!ipn || ipn.status !== 'approved' || !ipn.cart_id) return

  const cartId = ipn.cart_id
  const meta = ipn.metadata ?? {}
  const metaText = (key: string): string | null =>
    typeof meta[key] === 'string' ? meta[key] : null
  const currency = (ipn.currency ?? 'MXN').toUpperCase()
  const amountCents = ipn.amount_cents ?? 0
  const buyerName = ipn.buyer_name ?? null

  const order = await completeCart(cartId, 'mp webhook')
  if (!order) return alertPaidWithoutOrder(cartId)
  const buyerEmail = order.email ?? ipn.buyer_email ?? null

  // Print-ad placement? Mark it paid and send its own emails; it is not a shippable order.
  if (await handlePrintAdPaid({ cartId, medusaOrderId: order.orderId, amountCents, currency, buyerEmail, buyerName })) {
    tg.salePaid(emailMoney(amountCents, currency), 'Anuncio impreso', buyerEmail ?? 'anunciante', 'mercadopago')
    return
  }

  await announceSale({
    order,
    provider: 'mercadopago',
    via: 'webhook',
    productId: metaText('product_id') ?? '',
    offerId: metaText('offer_id'),
    fulfillmentMethod: metaText('fulfillment_method'),
    source: metaText('source'),
    amountCents,
    currency,
    buyerEmail,
    buyerName,
    eventTickets: await issuePaidTicketsForOrder(order.orderId),
    isSupport: (order.metadata.support as { kind?: string } | null)?.kind === 'support',
  })
}

export async function POST(req: NextRequest) {
  // ── Parse notification ────────────────────────────────────────────────────
  let body: Record<string, unknown> = {}
  try {
    body = await req.json() as Record<string, unknown>
  } catch { /* MP sometimes sends form-encoded; fall through */ }

  // Support both v2 body and v1 query-param formats
  const { searchParams } = new URL(req.url)
  const topic = (body.type ?? body.topic ?? searchParams.get('topic')) as string | undefined
  const dataId = (body.data as Record<string, unknown> | undefined)?.id
  const resourceId = String(dataId ?? body.id ?? searchParams.get('id') ?? '')

  // ── Route preapproval (subscription) notifications ────────────────────────
  if (topic === 'preapproval' && resourceId && resourceId !== 'undefined') {
    await handleMpPreapproval(resourceId).catch(e =>
      console.error('[mp webhook] preapproval handler error:', e),
    )
    return NextResponse.json({ received: true })
  }

  const paymentId = resourceId

  // Acknowledge non-payment topics immediately (merchant_order, etc.)
  if (topic !== 'payment' || !paymentId || paymentId === 'undefined') {
    return NextResponse.json({ received: true })
  }

  // ── Marketplace flow: seller_id carried on the preference notification_url ──
  // These payments live in the SELLER's MP account, so we can't fetch them with
  // the platform token. Delegate verification to the backend (which holds the
  // seller token), then complete + mirror.
  const sellerIdParam = searchParams.get('seller_id')
  if (sellerIdParam) {
    await handleMarketplaceMpPayment(sellerIdParam, paymentId).catch(e =>
      console.error('[mp webhook] marketplace handler error:', e),
    )
    return NextResponse.json({ received: true })
  }

  // ── Fetch & verify payment from MP (legacy / platform-collected) ──────────
  let payment
  try {
    payment = await getMpPayment(paymentId)
  } catch (err) {
    console.error('[mp webhook] failed to fetch payment:', paymentId, err)
    // Return 200 so MP doesn't endlessly retry a bad ID
    return NextResponse.json({ received: true })
  }

  // Only process approved payments
  if (payment.status !== 'approved') {
    return NextResponse.json({ received: true })
  }

  const amountCents = Math.round((payment.transaction_amount ?? 0) * 100)
  const currency    = (payment.currency_id ?? 'MXN').toUpperCase()
  const buyerEmail  = payment.payer?.email ?? null
  const buyerName   = [payment.payer?.first_name, payment.payer?.last_name]
    .filter(Boolean).join(' ').trim() || null

  // ── New Medusa-backed flow (cart_id in payment.metadata) ─────────────────
  const mpMeta = (payment.metadata ?? {}) as Record<string, string>
  if (mpMeta.cart_id) {
    const order = await authorizeCartWithMp(mpMeta.cart_id, paymentId) ? await completeCart(mpMeta.cart_id, 'mp webhook') : null
    if (!order) alertPaidWithoutOrder(mpMeta.cart_id)
    else await announceSale({
      order,
      provider: 'mercadopago',
      via: 'webhook',
      productId: mpMeta.product_id ?? '',
      offerId: mpMeta.offer_id,
      fulfillmentMethod: mpMeta.fulfillment_method,
      source: mpMeta.source,
      amountCents,
      currency,
      buyerEmail: order.email ?? buyerEmail,
      buyerName,
      eventTickets: await issuePaidTicketsForOrder(order.orderId),
      isSupport: (order.metadata.support as { kind?: string } | null)?.kind === 'support',
    })
    return NextResponse.json({ received: true })
  }

  // ── Legacy Supabase flow (external_reference has JSON) ───────────────────
  let ref: Record<string, string> = {}
  try {
    ref = JSON.parse(payment.external_reference ?? '{}') as Record<string, string>
  } catch { /* ignore */ }

  const { listing_id, shop_id, listing_type, offer_id } = ref
  if (!listing_id || !shop_id) {
    console.warn('[mp webhook] missing listing/shop in external_reference for payment:', paymentId)
    return NextResponse.json({ received: true })
  }

  // ── Idempotency — skip if already recorded ────────────────────────────────
  const { data: existing } = await db
    .from('marketplace_orders')
    .select('id')
    .eq('mp_payment_id', paymentId)
    .maybeSingle()

  if (existing) return NextResponse.json({ received: true })

  // ── Record order ──────────────────────────────────────────────────────────
  const { data: order } = await db
    .from('marketplace_orders')
    .insert({
      listing_id,
      shop_id,
      mp_preference_id: (payment as unknown as Record<string, unknown>).preference_id as string ?? null,
      mp_payment_id:    paymentId,
      mp_status:        payment.status,
      buyer_email:      buyerEmail,
      buyer_name:       buyerName,
      amount_cents:     amountCents,
      currency,
      status:           'paid',
      metadata:         offer_id ? { offer_id } : {},
    })
    .select('id')
    .single()

  if (!order) {
    console.error('[mp webhook] order insert failed for payment:', paymentId)
    return NextResponse.json({ received: true })
  }

  // ── Fire UCP webhook (non-fatal) ─────────────────────────────────────────
  deliverOrderWebhook(order.id, 'order.created').catch(e => console.error('[ucp-webhook] mp:', e))

  // ── Mark winning offer paid, decline competing offers, close mirror listing
  await markListingPurchased({ listingId: listing_id, offerId: offer_id })

  // ── Fetch listing + shop context for emails ───────────────────────────────
  const { data: listing } = await db
    .from('marketplace_listings')
    .select('id, title, currency, marketplace_shops!inner(name, clerk_user_id)')
    .eq('id', listing_id)
    .single()

  if (listing) {
    // ── Telegram admin alert ────────────────────────────────────────────────
    const amtFmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(amountCents / 100)
    tg.salePaid(amtFmt, listing.title, buyerEmail ?? 'comprador', 'mercadopago')

    const shop = listing.marketplace_shops as unknown as { name: string; clerk_user_id: string | null }
    const listingUrl    = `https://miyagisanchez.com/mx/l/${listing_id}`
    const amountFormatted = formatOfferAmount(amountCents, currency)
    const isDigital     = listing_type === 'digital'

    if (buyerEmail) {
      sendOrderConfirmedToBuyer({
        buyerEmail, buyerName,
        listingTitle: listing.title, listingUrl,
        amountPaid: amountFormatted, shopName: shop.name, isDigital,
      }).catch(e => console.error('[mp email] buyer:', e))
    }

    if (shop.clerk_user_id) {
      getSellerEmail(shop.clerk_user_id)
        .then(sellerEmail => {
          if (sellerEmail) {
            return sendSaleCompletedToSeller({
              sellerEmail, listingTitle: listing.title, listingUrl,
              amountPaid: amountFormatted, buyerName, buyerEmail, isDigital,
            })
          }
        })
        .catch(e => console.error('[mp email] seller:', e))
    }
  }

  return NextResponse.json({ received: true })
}

// ── Preapproval (subscription) handler ───────────────────────────────────────

async function handleMpPreapproval(preapprovalId: string) {
  const pa = await getMpPreapproval(preapprovalId)
  if (!pa) return

  // Map MP status → our status
  const statusMap: Record<string, string> = {
    authorized: 'active',
    paused:     'past_due',
    cancelled:  'canceled',
    pending:    'pending_authorization',
  }
  const newStatus = statusMap[pa.status ?? ''] ?? pa.status ?? 'unknown'

  // Upsert by mp_preapproval_id
  const { data: existing } = await db
    .from('marketplace_subscriptions')
    .select('id, status')
    .eq('mp_preapproval_id', preapprovalId)
    .maybeSingle()

  if (existing) {
    await db.from('marketplace_subscriptions')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', existing.id)

    // Alert on first activation
    if (existing.status !== 'active' && newStatus === 'active') {
      tg.alert(`✅ MP Suscripción activada\nPreapproval: ${preapprovalId}`)
    }
    if (newStatus === 'canceled') {
      tg.alert(`❌ MP Suscripción cancelada\nPreapproval: ${preapprovalId}`)
    }
  }
}

// MP sometimes sends IPN as GET with query params — acknowledge those too
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const topic     = searchParams.get('topic')
  const paymentId = searchParams.get('id')

  if (topic === 'payment' && paymentId) {
    // Re-route to POST handler logic via internal fetch (simpler: just return 200
    // and let the actual POST notification do the work — MP sends both)
    console.log('[mp webhook] GET IPN received for payment:', paymentId)
  }

  return NextResponse.json({ received: true })
}
