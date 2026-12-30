/**
 * POST /api/orders/[id]/confirm-delivery
 *
 * Buyer confirms delivery. For Medusa orders (order_*): proxies to
 * POST /store/buyer/me/orders/:id/confirm-delivery which handles escrow capture.
 */
import { NextRequest, NextResponse } from 'next/server'
import { buyerOrderAuth } from '@/lib/buyer-order-auth'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const buyer = await buyerOrderAuth(id)
  if (!buyer) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  if (!id.startsWith('order_')) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })
  const res = await fetch(`${MEDUSA_BASE}/store/buyer/me/orders/${id}/confirm-delivery`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-publishable-api-key': MEDUSA_PUB_KEY,
      ...buyer.headers,
    },
    body: JSON.stringify({}),
  })
  const data = await res.json()
  if (!res.ok) return NextResponse.json(data, { status: res.status })
  return NextResponse.json(data)

}
