/**
 * POST /api/orders/[id]/report-payment
 *
 * Buyer presses "Ya hice el pago" on a manual (SPEI/cash/DiMo) order. Three effects:
 *   1. Durably persists `buyer_reported_paid` on the Medusa order (the authoritative
 *      side-effect, #3b) so the state survives reload and both sides + agents read it.
 *   2. Notifies the SELLER through the preference seam (Pagos group) — email + push
 *      + their linked Telegram, per their settings (Granular Notifications S3.1).
 *   3. Pings the admin channel — best-effort observability nudge.
 * The authoritative confirmation is still the seller's "Confirmar pago recibido"
 * (which captures the payment).
 */

import { NextRequest, NextResponse } from 'next/server'
import { buyerOrderAuth } from '@/lib/buyer-order-auth'
import { tgNotify, escapeHtml } from '@/lib/telegram'
import { dispatchToSeller } from '@/lib/notifications/dispatch'
import { sendBuyerReportedPaymentToSeller } from '@/lib/email'
import { setEmailMarketFromCurrency } from '@/lib/email-market'

export const dynamic = 'force-dynamic'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://miyagisanchez.com'

/**
 * Resolve the seller (clerk_user_id + listing title) for an order so the
 * "buyer reported payment" event can reach them via the preference seam. The
 * route is buyer-authed, so we resolve the seller from the order itself. Reuses
 * the same shapes the return-request route reads. Best-effort: returns null when
 * it can't resolve (the durable persist + admin nudge still happen regardless).
 */
async function resolveSellerForOrder(
  id: string,
  buyer: Record<string, string>,
): Promise<{ clerkUserId: string; listingTitle: string; currency: string | null; buyerEmail: string | null } | null> {
  // Medusa-backed order — the embedded marketplace_* shape (same as return-request).
  if (id.startsWith('order_')) {
    try {
      const res = await fetch(`${MEDUSA_BASE}/store/buyer/me/orders/${id}`, {
        headers: { 'x-publishable-api-key': MEDUSA_PUB_KEY, ...buyer },
      })
      if (res.ok) {
        const data = (await res.json()) as {
          order?: {
            marketplace_shops?: { clerk_user_id?: string }
            marketplace_listings?: { title?: string }
            currency?: string | null
            buyer_email?: string | null
          }
        }
        const cid = data.order?.marketplace_shops?.clerk_user_id
        if (cid) return { clerkUserId: cid, listingTitle: data.order?.marketplace_listings?.title ?? 'tu pedido', currency: data.order?.currency ?? null, buyerEmail: data.order?.buyer_email ?? null }
      }
    } catch {
      /* fall through → null */
    }
    return null
  }

  return null
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const buyer = await buyerOrderAuth(id)
  if (!buyer) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  // ── Durable persist on the Medusa order (the authoritative effect) ──────────
  // Medusa-backed orders carry an "order_" id. Surface a real failure to the buyer
  // (their click must stick); legacy/non-Medusa ids fall through to the nudge only.
  if (id.startsWith('order_')) {
    try {
      const res = await fetch(`${MEDUSA_BASE}/store/buyer/me/orders/${id}/report-payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-publishable-api-key': MEDUSA_PUB_KEY,
          ...buyer.headers,
        },
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string }
        return NextResponse.json(
          { error: data.message ?? 'No se pudo registrar tu aviso de pago.' },
          { status: res.status },
        )
      }
    } catch {
      return NextResponse.json({ error: 'Sin conexión. Inténtalo de nuevo.' }, { status: 502 })
    }
  }

  // ── Seller notification through the preference seam (Pagos group) ───────────
  // email + push + linked Telegram, respecting the seller's per-channel prefs.
  // Default-on for email/push → today's behaviour is preserved; Telegram is opt-in.
  const seller = await resolveSellerForOrder(id, buyer.headers)
  const buyerEmail = seller?.buyerEmail ?? null
  if (seller) {
    setEmailMarketFromCurrency(seller.currency)
    const orderUrl = `${SITE_URL}/shop/manage/orders/${id}`
    void dispatchToSeller(seller.clerkUserId, {
      group: 'payments',
      email: (to) =>
        sendBuyerReportedPaymentToSeller({ sellerEmail: to, listingTitle: seller.listingTitle, buyerEmail, orderUrl }),
      push: {
        kind: 'order',
        title: 'El comprador avisó que pagó',
        body: `${seller.listingTitle} — verifica y confirma`,
        url: orderUrl,
      },
      telegram:
        `💸 <b>El comprador avisó que pagó</b>\n${escapeHtml(seller.listingTitle)}\n` +
        (buyerEmail ? `Comprador: ${escapeHtml(buyerEmail)}\n` : '') +
        `Verifica el depósito y confírmalo en tu panel.`,
    })
  }

  // ── Best-effort admin observability nudge (unchanged surface) ───────────────
  tgNotify(
    `💸 Pedido ${id}: ${buyerEmail ?? 'comprador'} avisa que ya hizo el pago (pago directo) — verifica y confírmalo en el panel del vendedor.`,
  ).catch(() => {})

  return NextResponse.json({ ok: true })
}
