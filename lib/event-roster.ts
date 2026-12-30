import type { EventTicket } from '@/lib/event-ticket-state'

export type EventRosterRow = {
  id: string
  attendee_name: string | null
  attendee_email: string | null
  ticket_token: string
  state: EventTicket['state']
  issued_at: string | null
  redeemed_at: string | null
}

export interface OrderWithTickets {
  id: string
  buyer_name?: string | null
  buyer_email?: string | null
  event_tickets?: EventTicket[] | null
}

/** The tickets sold for one event listing, across the seller's orders. */
export function rosterFromOrders(orders: readonly OrderWithTickets[], productId: string): EventRosterRow[] {
  return orders.flatMap((order) => (order.event_tickets ?? [])
    .filter((ticket) => ticket.product_id === productId || ticket.event_id === productId)
    .map((ticket) => ({
      id: `${order.id}:${ticket.token}`,
      attendee_name: ticket.attendee_name ?? order.buyer_name ?? null,
      attendee_email: ticket.attendee_email ?? order.buyer_email ?? null,
      ticket_token: ticket.token,
      state: ticket.state,
      issued_at: ticket.issued_at,
      redeemed_at: ticket.redeemed_at ?? null,
    })))
}
