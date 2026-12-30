/**
 * UCP Order Webhooks — HMAC-SHA256 signed delivery
 *
 * When an order is paid (via MercadoPago, Stripe, or manual),
 * we fire a signed POST to the shop's configured ucp_webhook_url.
 *
 * Payload: { event, order, listing, buyer }
 * Signature header: X-UCP-Signature: sha256=<hex>
 *
 * Retry policy: 3 attempts with exponential back-off (0, 2s, 8s).
 * Failures are logged but never throw — orders are never blocked.
 */

import { db } from '@/lib/supabase'

// ── Types ─────────────────────────────────────────────────────────────────────

export type UcpWebhookEvent = 'order.created' | 'order.paid' | 'order.shipped' | 'order.cancelled'

export interface UcpWebhookPayload {
  event:     UcpWebhookEvent
  timestamp: string
  order: {
    id:              string
    status:          string
    amount_cents:    number
    currency:        string
    payment_method:  string | null
    created_at:      string
  }
  listing: {
    id:    string
    title: string
    url:   string
  }
  buyer: {
    email: string
    name:  string | null
  }
  shop: {
    id: string
  }
}

// ── HMAC helper ───────────────────────────────────────────────────────────────

async function signPayload(body: string, secret: string): Promise<string> {
  const enc  = new TextEncoder()
  const key  = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  )
  const sig  = await crypto.subtle.sign('HMAC', key, enc.encode(body))
  const hex  = Array.from(new Uint8Array(sig))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
  return `sha256=${hex}`
}

// ── Delivery with retry ───────────────────────────────────────────────────────

const RETRY_DELAYS_MS = [0, 2000, 8000]

async function deliver(url: string, body: string, signature: string): Promise<boolean> {
  for (let attempt = 0; attempt < RETRY_DELAYS_MS.length; attempt++) {
    if (RETRY_DELAYS_MS[attempt] > 0) {
      await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt]))
    }
    try {
      const res = await fetch(url, {
        method:  'POST',
        headers: {
          'Content-Type':     'application/json',
          'X-UCP-Signature':  signature,
          'X-UCP-Version':    '1',
          'User-Agent':       'MiyagiSanchez-UCP/1.0',
        },
        body,
        signal: AbortSignal.timeout(10_000), // 10s per attempt
      })
      if (res.ok) return true
      console.warn(`[ucp-webhook] attempt ${attempt + 1} got HTTP ${res.status} from ${url}`)
    } catch (err) {
      console.warn(`[ucp-webhook] attempt ${attempt + 1} fetch error:`, err)
    }
  }
  return false
}

// ── Public API ────────────────────────────────────────────────────────────────

/** What the sale already knows; nothing about the order is looked up again. */
export type OrderWebhookSale = {
  orderId: string
  productId: string
  title: string
  url: string
  amountCents: number
  currency: string
  paymentMethod: string
  buyerEmail: string | null
  buyerName: string | null
}

/** Tell the shop's own system about an order. Never throws: failures are logged only. */
export async function deliverOrderWebhook(sellerId: string, sale: OrderWebhookSale, event: UcpWebhookEvent = 'order.created'): Promise<void> {
  try {
    const { data: shop, error } = await db
      .from('marketplace_shops')
      .select('id, ucp_webhook_url, ucp_webhook_secret')
      .eq('metadata->>medusa_seller_id', sellerId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!shop?.ucp_webhook_url || !shop.ucp_webhook_secret) return  // not configured

    const now = new Date().toISOString()
    const payload: UcpWebhookPayload = {
      event,
      timestamp: now,
      order: { id: sale.orderId, status: 'paid', amount_cents: sale.amountCents, currency: sale.currency, payment_method: sale.paymentMethod, created_at: now },
      listing: { id: sale.productId, title: sale.title, url: sale.url },
      buyer: { email: sale.buyerEmail ?? '', name: sale.buyerName },
      shop: { id: shop.id },
    }
    const body = JSON.stringify(payload)
    if (!await deliver(shop.ucp_webhook_url, body, await signPayload(body, shop.ucp_webhook_secret))) {
      console.error(`[ucp-webhook] all retries exhausted for order ${sale.orderId}`)
    }
  } catch (err) {
    console.error('[ucp-webhook] unexpected error:', err)
  }
}
