import 'server-only'

import { auth } from '@clerk/nextjs/server'
import { isTicketToken, readEventTickets, type EventTicket } from '@/lib/event-ticket-state'
import { rosterFromOrders, type EventRosterRow, type OrderWithTickets } from '@/lib/event-roster'
import { activeShopHeader } from '@/lib/active-shop'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_INTERNAL_SECRET = process.env.MEDUSA_INTERNAL_SECRET ?? ''

export type PaidTicketRedeemResult =
  | { status: 'valid'; ticket: EventTicket }
  | { status: 'already_used'; ticket?: EventTicket | null }
  | { status: 'not_found' }
  | { status: 'wrong_seller' }
  | { status: 'unavailable' }

export async function issuePaidTicketsForOrder(orderId: string): Promise<EventTicket[]> {
  if (!MEDUSA_INTERNAL_SECRET) return []

  try {
    const res = await fetch(`${MEDUSA_BASE}/internal/events-ticketing/orders/${encodeURIComponent(orderId)}/issue`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-secret': MEDUSA_INTERNAL_SECRET,
      },
    })
    if (!res.ok) {
      console.error('[event-tickets] paid issue failed:', orderId, res.status)
      return []
    }
    const data = await res.json().catch(() => ({})) as { tickets?: unknown }
    return readEventTickets(data.tickets)
  } catch (e) {
    console.error('[event-tickets] paid issue failed:', e)
    return []
  }
}

export async function redeemPaidTicketForSeller(input: {
  token: string
  sellerId: string
  redeemedBy: string
}): Promise<PaidTicketRedeemResult> {
  if (!MEDUSA_INTERNAL_SECRET || !isTicketToken(input.token)) return { status: 'not_found' }

  try {
    const res = await fetch(`${MEDUSA_BASE}/internal/events-ticketing/redeem`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-secret': MEDUSA_INTERNAL_SECRET,
      },
      body: JSON.stringify(input),
    })
    const data = await res.json().catch(() => ({})) as PaidTicketRedeemResult
    if (res.status === 409) return {
      status: 'already_used',
      ticket: 'ticket' in data ? data.ticket ?? null : null,
    }
    if (res.status === 403) return { status: 'wrong_seller' }
    if (res.status === 404) return { status: 'not_found' }
    if (!res.ok) return { status: 'unavailable' }
    return data
  } catch (e) {
    console.error('[event-tickets] paid redeem failed:', e)
    return { status: 'unavailable' }
  }
}

/** Tickets sold for one event listing, from the signed-in seller's real orders. Null = the orders could not be read. */
export async function getTicketRoster(productId: string): Promise<EventRosterRow[] | null> {
  const { getToken } = await auth()
  const clerkJwt = await getToken()
  if (!clerkJwt) return null
  try {
    const res = await fetch(`${MEDUSA_BASE}/store/sellers/me/orders`, {
      headers: {
        'x-publishable-api-key': process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? '',
        Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()),
      },
      cache: 'no-store',
    })
    if (!res.ok) return null
    const { orders } = await res.json() as { orders?: OrderWithTickets[] }
    return rosterFromOrders(orders ?? [], productId)
  } catch (e) {
    console.error('[event-tickets] roster failed:', e)
    return null
  }
}
