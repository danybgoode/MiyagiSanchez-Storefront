/**
 * PATCH /api/orders/[id] — the seller moves an order along.
 *   body: { status, carrier?, tracking_number? }
 * The backend checks ownership and which move is allowed. The buyer confirms receipt through ./confirm-delivery.
 */
import { NextRequest, NextResponse } from 'next/server'
import { currentUser, auth } from '@clerk/nextjs/server'
import { activeShopHeader } from '@/lib/active-shop'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  let body: { status?: string; carrier?: string; tracking_number?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
  }

  if (!body.status) {
    return NextResponse.json({ error: 'status requerido.' }, { status: 400 })
  }

  const newStatus = body.status!

  if (!id.startsWith('order_')) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 })
  const { getToken } = await auth()
  const clerkJwt = await getToken()
  const PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

  const medusaRes = await fetch(`${MEDUSA_BASE}/store/sellers/me/orders/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'x-publishable-api-key': PUB_KEY,
      ...(clerkJwt ? { Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) } : {}),
    },
    body: JSON.stringify({ status: newStatus, carrier: body.carrier, tracking_number: body.tracking_number }),
  })

  if (!medusaRes.ok) {
    const err = await medusaRes.json().catch(() => ({})) as { message?: string }
    return NextResponse.json({ error: err.message ?? 'Error al actualizar.' }, { status: medusaRes.status })
  }

  return NextResponse.json({ status: newStatus })
}
