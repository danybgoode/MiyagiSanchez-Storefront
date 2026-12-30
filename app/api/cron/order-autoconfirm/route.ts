/**
 * GET /api/cron/order-autoconfirm
 *
 * Closes orders delivered 7 days ago that the buyer never confirmed.
 * Called daily by the server's `miyagi-cron-order-autoconfirm` timer; protected by CRON_SECRET.
 */
import { NextRequest, NextResponse } from 'next/server'
import { tg } from '@/lib/telegram'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_AUTO_CONFIRM_DAYS = 7

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_INTERNAL_SECRET = process.env.MEDUSA_INTERNAL_SECRET ?? ''

/** How many delivered orders were closed; null when the backend could not be asked. */
async function confirmDelivered(): Promise<number | null> {
  if (!MEDUSA_INTERNAL_SECRET) return null
  try {
    const res = await fetch(`${MEDUSA_BASE}/internal/autoconfirm-delivered`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': MEDUSA_INTERNAL_SECRET },
      body: JSON.stringify({ days: DEFAULT_AUTO_CONFIRM_DAYS }),
    })
    if (!res.ok) return null
    const data = await res.json() as { confirmed?: number }
    return data.confirmed ?? 0
  } catch (e) {
    console.error('[auto-confirm] medusa autoconfirm error:', e)
    return null
  }
}

export async function GET(req: NextRequest) {
  // Validate cron secret
  const secret = req.headers.get('x-cron-secret') ?? req.nextUrl.searchParams.get('secret')
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const confirmed = await confirmDelivered()
  // "Could not check" must not look like "nothing to confirm".
  if (confirmed === null) return NextResponse.json({ error: 'El servidor de pedidos no respondió.' }, { status: 502 })
  if (confirmed > 0) tg.alert(`⏰ Auto-confirmados ${confirmed} pedido(s) entregados sin confirmar.`).catch(() => {})
  return NextResponse.json({ confirmed })
}
