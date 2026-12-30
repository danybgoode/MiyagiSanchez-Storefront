import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { activeShopHeader } from '@/lib/active-shop'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const PUB_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

async function medusaFetch(path: string, clerkJwt: string, options?: RequestInit) {
  return fetch(`${MEDUSA_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-publishable-api-key': PUB_KEY,
      Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()),
      ...(options?.headers ?? {}),
    },
  })
}

async function authed() {
  const { userId, getToken } = await auth()
  if (!userId) return { error: NextResponse.json({ error: 'No autenticado.' }, { status: 401 }) }
  const clerkJwt = await getToken()
  if (!clerkJwt) return { error: NextResponse.json({ error: 'Error de autenticación.' }, { status: 401 }) }
  return { clerkJwt }
}

// PATCH /api/sell/collections/:id — rename a collection
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const a = await authed()
  if (a.error) return a.error

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 }) }

  const res = await medusaFetch(`/store/sellers/me/collections/${id}`, a.clerkJwt, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  return NextResponse.json(data, { status: res.status })
}

// DELETE /api/sell/collections/:id — delete a collection (never touches its products)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const a = await authed()
  if (a.error) return a.error

  const res = await medusaFetch(`/store/sellers/me/collections/${id}`, a.clerkJwt, { method: 'DELETE' })
  const data = await res.json().catch(() => ({}))
  return NextResponse.json(data, { status: res.status })
}
