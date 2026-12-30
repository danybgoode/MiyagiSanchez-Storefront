import { NextResponse, type NextRequest } from 'next/server'
import { resolveCurrentSeller } from '@/lib/current-seller'
import { getTicketRoster } from '@/lib/paid-event-tickets'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await resolveCurrentSeller())) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
  const roster = await getTicketRoster(id)
  // `null` is «could not read the orders», never «nobody bought a ticket».
  if (!roster) return NextResponse.json({ error: 'No se pudo cargar la lista. Intenta de nuevo.' }, { status: 502 })
  return NextResponse.json({ roster })
}
