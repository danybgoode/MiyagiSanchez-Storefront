import { createHmac } from 'node:crypto'

/**
 * The private link to ONE order, for a buyer who has no account. Server only (it reads a secret).
 *
 * The backend checks the key (its src/lib/order-link.ts must derive the same bytes; the fixed example in both specs
 * holds them together). It opens that order and nothing else, and it does not expire: the confirmation email must still
 * open the order when somebody asks for a return weeks later.
 *
 * 🚨 The key never stays in the address. `/pedido/<id>/<key>` stores it in a cookie and redirects to `/pedido/<id>`,
 * because analytics and pixels record every address a page has.
 */
export const ORDER_KEY_HEADER = 'x-order-key'
export const orderKeyCookie = (orderId: string) => `order_key_${orderId}`
export const isOrderId = (id: string) => /^order_[A-Za-z0-9]+$/.test(id)

export function orderKey(orderId: string, secret: string | undefined = process.env.CLERK_SECRET_KEY): string | null {
  if (!secret || !orderId) return null
  const key = createHmac('sha256', secret).update('order-link:v1').digest()
  return createHmac('sha256', key).update(orderId).digest('base64url')
}

/** Where a buyer opens their order: their account when they have one, otherwise the private link. */
export function buyerOrderPath(orderId: string, buyerClerkId: string | null | undefined): string {
  const key = buyerClerkId ? null : orderKey(orderId)
  return key ? `/pedido/${orderId}/${key}` : `/account/orders/${orderId}`
}
