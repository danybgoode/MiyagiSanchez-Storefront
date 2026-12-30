/**
 * GET /api/cron/reconcile-checkouts
 *
 * Safety net for the checkout flow. Catches carts that were paid at the
 * provider but never completed into a Medusa order (buyer closed the redirect
 * tab AND the provider webhook missed/misfired).
 *
 * Flow:
 *   1. Ask the Medusa backend to scan for incomplete-but-paid carts. The backend
 *      re-checks Stripe/MP as the source of truth and patches the payment
 *      session so authorizePayment will pass.
 *   2. For each ready cart, call the built-in /store/carts/:id/complete (the same
 *      idempotent path the webhooks use) → creates the Medusa order.
 *   3. Announce the sale (buyer + seller) unless the provider's notice already did.
 *   4. Telegram alert so Daniel knows a reconciliation happened (these are
 *      exceptions worth eyeballing).
 *
 * Called by Vercel Cron (see vercel.json). Protected by CRON_SECRET.
 */
import { NextRequest, NextResponse } from 'next/server'
import { announceSale } from '@/lib/announce-sale'
import { completeCart } from '@/lib/complete-cart'
import { handlePrintAdPaid } from '@/lib/print-server'
import { tg } from '@/lib/telegram'
import { issuePaidTicketsForOrder } from '@/lib/paid-event-tickets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''
const INTERNAL_SECRET = process.env.MEDUSA_INTERNAL_SECRET ?? ''

type ReadyCart = {
  cart_id: string
  provider: 'stripe' | 'mercadopago'
  product_id: string
  seller_id: string
  amount_cents: number
  currency: string
  buyer_email: string | null
  buyer_name: string | null
  fulfillment_method: string | null
  pickup_spot_id: string | null
  shipping_amount_cents: number
  shipping_quote: {
    rate_id: string
    carrier: string | null
    service: string | null
    amount_cents: number
    currency: string
    delivery_estimate: number | null
    delivery_label: string | null
  } | null
  offer_id: string | null
  stripe_session_id: string | null
  mp_payment_id: string | null
}

export async function GET(req: NextRequest) {
  // Accept either the Vercel cron secret OR the backend Medusa job's internal
  // secret (the scheduled job now lives on the backend; see
  // apps/backend/src/jobs/reconcile-checkouts.ts).
  const cronSecret = req.headers.get('x-cron-secret') ?? req.nextUrl.searchParams.get('secret')
  const internalSecret = req.headers.get('x-internal-secret')
  const cronOk = !!process.env.CRON_SECRET && cronSecret === process.env.CRON_SECRET
  const internalOk = !!process.env.MEDUSA_INTERNAL_SECRET && internalSecret === process.env.MEDUSA_INTERNAL_SECRET
  if (!cronOk && !internalOk) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // ── 1. Ask the backend for paid-but-incomplete carts ──────────────────────
  let ready: ReadyCart[] = []
  try {
    const scanRes = await fetch(`${MEDUSA_BASE}/store/carts/scan-incomplete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-publishable-api-key': MEDUSA_PUB_KEY,
        'x-internal-secret': INTERNAL_SECRET,
      },
      body: JSON.stringify({ older_than_minutes: 10, max_age_hours: 24 }),
      cache: 'no-store',
    })
    if (!scanRes.ok) {
      const b = await scanRes.json().catch(() => ({}))
      console.error('[reconcile] scan-incomplete failed:', b)
      return NextResponse.json({ error: 'scan failed', detail: b }, { status: 502 })
    }
    const data = await scanRes.json()
    ready = (data?.ready ?? []) as ReadyCart[]
  } catch (e) {
    console.error('[reconcile] scan-incomplete error:', e)
    return NextResponse.json({ error: 'scan error' }, { status: 502 })
  }

  if (ready.length === 0) {
    return NextResponse.json({ reconciled: 0, message: 'No incomplete-paid carts.' })
  }

  // ── 2-3. Complete each cart + announce it ─────────────────────────
  const failed: string[] = []
  const reconciled: Array<{ cartId: string; orderId: string; created: boolean; provider: string }> = []

  for (const c of ready) {
    const order = await completeCart(c.cart_id, 'reconcile')
    if (!order) { failed.push(c.cart_id); continue }
    const orderId = order.orderId
    const buyerEmail = order.email ?? c.buyer_email
    if (await handlePrintAdPaid({
      cartId: c.cart_id, medusaOrderId: orderId, amountCents: c.amount_cents, currency: c.currency, buyerEmail, buyerName: c.buyer_name,
    })) { reconciled.push({ cartId: c.cart_id, orderId, created: true, provider: c.provider }); continue }

    // False when a late provider notice already announced this order.
    const created = await announceSale({
      order,
      provider: c.provider,
      via: 'reconcile',
      productId: c.product_id,
      offerId: c.offer_id,
      fulfillmentMethod: c.fulfillment_method,
      source: typeof order.metadata.source === 'string' ? order.metadata.source : null,
      amountCents: c.amount_cents,
      currency: c.currency,
      buyerEmail,
      buyerName: c.buyer_name,
      eventTickets: await issuePaidTicketsForOrder(orderId),
      isSupport: (order.metadata.support as { kind?: string } | null)?.kind === 'support',
    })

    reconciled.push({ cartId: c.cart_id, orderId, created, provider: c.provider })
  }

  const newlyCreated = reconciled.filter(r => r.created)
  if (newlyCreated.length > 0) {
    const lines = newlyCreated.map(r => `• ${r.provider} — order ${r.orderId} (cart ${r.cartId})`).join('\n')
    tg.alert(`🔧 Reconciliados ${newlyCreated.length} pedido(s) pagados sin completar:\n${lines}`).catch(() => {})
  }

  // Paid money with no order behind it is the one thing this job must never stay quiet about.
  if (failed.length > 0) {
    tg.alert(`🚨 ${failed.length} pago(s) sin pedido tras reintentar: ${failed.join(', ')}`).catch(() => {})
  }

  return NextResponse.json({
    failed,
    reconciled: reconciled.length,
    newly_created: newlyCreated.length,
    orders: reconciled,
  })
}
