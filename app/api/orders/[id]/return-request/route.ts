/**
 * POST /api/orders/[id]/return-request  — buyer opens a return request
 * GET  /api/orders/[id]/return-request  — get return request state for this order
 *
 * Routes to the Medusa backend for Medusa order IDs (order_*).
 * Sends emails via Resend after the backend creates the return record.
 */
import { NextRequest, NextResponse } from 'next/server'
import { buyerOrderAuth } from '@/lib/buyer-order-auth'
import { buyerOrderPath } from '@/lib/order-link'
import { sendReturnRequestToSeller, sendReturnRequestConfirmedToBuyer } from '@/lib/email'
import { tg, escapeHtml } from '@/lib/telegram'
import { dispatchToSeller, dispatchToBuyer } from '@/lib/notifications/dispatch'
import { buildBuyerMessage } from '@/lib/notifications/buyer-messages'
import { setEmailMarketFromCurrency } from '@/lib/email-market'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const PUB_KEY    = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

async function medusaFetch(path: string, buyer: Record<string, string>, options?: RequestInit) {
  return fetch(`${MEDUSA_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-publishable-api-key': PUB_KEY,
      ...buyer,
      ...(options?.headers ?? {}),
    },
  })
}

// ── GET ───────────────────────────────────────────────────────────────────────

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const buyer = await buyerOrderAuth(id)
  if (!buyer) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  if (!id.startsWith('order_')) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })
  const res = await medusaFetch(`/store/buyer/me/orders/${id}/return-request`, buyer.headers)
  const data = await res.json()
  if (!res.ok) return NextResponse.json({ error: data.message ?? 'Error.' }, { status: res.status })
  return NextResponse.json({ request: data.return_request })
}

// ── POST ──────────────────────────────────────────────────────────────────────

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const buyer = await buyerOrderAuth(id)
  if (!buyer) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  let body: { reason?: string; description?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
  }

  if (!id.startsWith('order_')) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })

  const res = await medusaFetch(`/store/buyer/me/orders/${id}/return-request`, buyer.headers, {
    method: 'POST',
    body: JSON.stringify({ reason: body.reason, description: body.description }),
  })
  const data = await res.json() as { return_request?: Record<string, unknown>; message?: string }
  if (!res.ok) return NextResponse.json({ error: data.message ?? 'Error al crear la solicitud.' }, { status: res.status })

  const returnReq = data.return_request!
  const siteUrl   = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://miyagisanchez.com'

  // Resolve seller for email notification
  try {
    const orderRes = await medusaFetch(`/store/buyer/me/orders/${id}`, buyer.headers)
    if (orderRes.ok) {
      const orderData = await orderRes.json() as { order?: { marketplace_shops?: { id?: string; name?: string; clerk_user_id?: string }; marketplace_listings?: { title?: string }; currency?: string | null } }
      setEmailMarketFromCurrency(orderData.order?.currency)
      const shop    = orderData.order?.marketplace_shops
      const listing = orderData.order?.marketplace_listings
      const listingTitle = listing?.title ?? 'Producto'
      const shopName     = shop?.name ?? 'Vendedor'

      if (shop?.clerk_user_id) {
        const orderUrl = `${siteUrl}/shop/manage/orders/${id}`
        const reason   = body.reason ?? ''
        // Seller notification through the preference seam (Devoluciones group):
        // email + push + linked Telegram, per the seller's prefs. The seam
        // resolves the seller email itself, only when the email channel is on.
        void dispatchToSeller(shop.clerk_user_id, {
          group: 'returns',
          email: (to) =>
            sendReturnRequestToSeller({
              sellerEmail:  to,
              shopName,
              buyerName:    null,
              buyerEmail:   (returnReq.buyer_email as string) ?? '',
              listingTitle,
              reason,
              description:  body.description?.trim() ?? null,
              orderUrl,
            }),
          push: { kind: 'order', title: 'Nueva solicitud de devolución', body: listingTitle, url: orderUrl },
          telegram:
            `↩️ <b>Nueva solicitud de devolución</b>\n${escapeHtml(listingTitle)}\n` +
            `Motivo: ${escapeHtml(reason)}\nRevísala en tu panel.`,
        })
      }
      // Buyer "Devoluciones" confirmation — the buyer initiated this.
      const buyerUrl = `${siteUrl}${buyerOrderPath(id, buyer.viaLink ? null : buyer.userId)}`
      const reqMsg = buildBuyerMessage('return_requested', { listingTitle, url: buyerUrl })
      void dispatchToBuyer(
        { clerkUserId: buyer.viaLink ? null : buyer.userId, email: (returnReq.buyer_email as string) ?? '' },
        {
          group: 'buyer.devoluciones',
          email: to =>
            sendReturnRequestConfirmedToBuyer({
              buyerEmail: to,
              buyerName:  null,
              listingTitle,
              shopName,
              orderUrl: buyerUrl,
            }),
          push: reqMsg.push,
          telegram: reqMsg.telegram,
        },
      )

      tg.alert(`↩ Solicitud de devolución (Medusa)\n${listingTitle}\nMotivo: ${body.reason}`).catch(() => {})
    }
  } catch { /* non-fatal — emails best-effort */ }

  return NextResponse.json({ return_request: returnReq }, { status: 201 })
}

// ── PATCH — buyer confirms receipt of an off-platform (SPEI/cash) refund ──────
// Closes the two-sided ladder: transferencia_pendiente → confirmado. Only the buyer
// can close it (the seller's "Ya transferí" is not enough). Medusa-only.

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const buyer = await buyerOrderAuth(id)
  if (!buyer) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  let body: { action?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
  }
  if (body.action !== 'confirm_receipt') {
    return NextResponse.json({ error: 'Acción inválida.' }, { status: 422 })
  }
  // The off-platform ladder lives on the Medusa order metadata — legacy orders never
  // reach the buyer-confirm step.
  if (!id.startsWith('order_')) {
    return NextResponse.json({ error: 'Esta acción solo está disponible para pedidos recientes.' }, { status: 422 })
  }


  const res = await medusaFetch(`/store/buyer/me/orders/${id}/return-request`, buyer.headers, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'confirm_receipt' }),
  })
  const data = await res.json() as { refund_state?: string; message?: string }
  if (!res.ok) return NextResponse.json({ error: data.message ?? 'Error al confirmar el reembolso.' }, { status: res.status })

  // Notify the seller that the buyer confirmed receipt — the refund is now closed
  // (best-effort, via the seller's Devoluciones preferences).
  try {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://miyagisanchez.com'
    const orderRes = await medusaFetch(`/store/buyer/me/orders/${id}`, buyer.headers)
    if (orderRes.ok) {
      const orderData = await orderRes.json() as { order?: { marketplace_shops?: { clerk_user_id?: string }; marketplace_listings?: { title?: string } } }
      const shop = orderData.order?.marketplace_shops
      const listingTitle = orderData.order?.marketplace_listings?.title ?? 'Producto'
      if (shop?.clerk_user_id) {
        const orderUrl = `${siteUrl}/shop/manage/orders/${id}`
        void dispatchToSeller(shop.clerk_user_id, {
          group: 'returns',
          push: { kind: 'order', title: 'Reembolso confirmado por el comprador', body: listingTitle, url: orderUrl },
          telegram: `✅ <b>Reembolso confirmado por el comprador</b>\n${escapeHtml(listingTitle)}\nLa devolución quedó cerrada.`,
        })
      }
      tg.alert(`✅ Reembolso confirmado por el comprador (Medusa)\n${listingTitle}`).catch(() => {})
    }
  } catch { /* non-fatal */ }

  return NextResponse.json({ refund_state: data.refund_state ?? 'confirmado' })
}
