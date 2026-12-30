/**
 * Who may download a digital product: its seller, or a buyer whose own Medusa order contains it and is really paid.
 *
 * The orders come from `/store/buyer/me/orders`, which only ever returns the signed-in buyer's orders, so ownership is
 * already settled. `payment_captured` is the money question: `status: 'paid'` is also the default of an order that
 * was only authorized. A refund closes the door again.
 */
export type BuyerOrder = {
  id: string
  status?: string | null
  payment_captured?: boolean
  line_items?: Array<{ product_id?: string | null }> | null
}

const TAKEN_BACK = new Set(['refunded', 'cancelled', 'canceled', 'returned'])

export function paidOrderFor(productId: string, orders: BuyerOrder[]): BuyerOrder | null {
  return orders.find((order) =>
    order.payment_captured === true
    && !TAKEN_BACK.has(order.status ?? '')
    && (order.line_items ?? []).some((item) => item.product_id === productId)) ?? null
}
