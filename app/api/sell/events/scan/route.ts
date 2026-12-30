import { NextRequest, NextResponse } from 'next/server'
import { isTicketToken } from '@/lib/event-ticket-state'
import { redeemPaidTicketForSeller } from '@/lib/paid-event-tickets'
import { resolveCurrentSeller } from '@/lib/current-seller'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const context = await resolveCurrentSeller()
  if (!context) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  let body: { token?: string }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 }) }

  const token = body.token?.trim()
  if (!isTicketToken(token)) return NextResponse.json({ status: 'not_found' }, { status: 404 })

  const paid = await redeemPaidTicketForSeller({
    token,
    sellerId: context.seller.id,
    redeemedBy: context.userId,
  })
  if (paid.status === 'valid') {
    return NextResponse.json({ status: 'valid', source: 'paid', ticket: paid.ticket })
  }
  if (paid.status === 'already_used') return NextResponse.json({ status: 'already_used', source: 'paid', ticket: paid.ticket ?? null }, { status: 409 })
  if (paid.status === 'wrong_seller') return NextResponse.json({ status: 'wrong_seller' }, { status: 403 })
  if (paid.status === 'unavailable') return NextResponse.json({ status: 'unavailable' }, { status: 502 })

  return NextResponse.json({ status: 'not_found' }, { status: 404 })
}
