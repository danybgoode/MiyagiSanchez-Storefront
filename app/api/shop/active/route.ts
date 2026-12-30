/** POST /api/shop/active { id } — which of the caller's shops this device works in (lib/active-shop.ts). */
import { NextResponse, type NextRequest } from 'next/server'
import { ACTIVE_SHOP_COOKIE } from '@/lib/active-shop-core'
import { getMySeller } from '@/lib/get-my-seller'

export async function POST(req: NextRequest) {
  const { id } = (await req.json().catch(() => ({}))) as { id?: unknown }
  const mine = await getMySeller()
  if (!mine) return NextResponse.json({ error: 'Inicia sesión para continuar.' }, { status: 401 })
  if (!mine.shops.some((shop) => shop.id === id)) {
    return NextResponse.json({ error: 'Esa tienda no es tuya.' }, { status: 403 })
  }
  const res = NextResponse.json({ ok: true })
  res.cookies.set(ACTIVE_SHOP_COOKIE, id as string, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365,
  })
  return res
}
