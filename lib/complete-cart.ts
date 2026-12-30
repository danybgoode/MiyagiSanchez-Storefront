/** Complete a paid Medusa cart. Idempotent in Medusa: completing twice returns the same order. */
import { personalizationFromOrderItems, type PersonalizationBlock } from './personalization'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

export type CompletedCart = {
  orderId: string
  /** The address the buyer typed at checkout; Mercado Pago's payer address can be another one, or masked. */
  email: string | null
  metadata: Record<string, unknown>
  personalization: PersonalizationBlock[]
  buyerClerkId: string | null
}

/**
 * `fields=%2Bcustomer.metadata` ADDS the customer's metadata to Medusa's default fields (`+` prefix; percent-encoded
 * because a literal `+` in a query string decodes as a space), so the buyer's Clerk id reaches their preferences.
 */
export async function completeCart(cartId: string, label: string): Promise<CompletedCart | null> {
  try {
    const res = await fetch(`${MEDUSA_BASE}/store/carts/${cartId}/complete?fields=%2Bcustomer.metadata`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-publishable-api-key': MEDUSA_PUB_KEY },
      cache: 'no-store',
    })
    const data = await res.json().catch(() => ({}))
    const order = data?.order
    if (!res.ok || !order?.id) {
      console.error(`[${label}] cart did not become an order:`, cartId, res.status, data?.message ?? data?.error ?? data?.type)
      return null
    }
    return {
      orderId: order.id as string,
      email: (order.email as string | undefined) ?? null,
      metadata: (order.metadata ?? {}) as Record<string, unknown>,
      personalization: personalizationFromOrderItems(order.items),
      buyerClerkId: (order.customer?.metadata?.clerk_user_id as string | undefined) ?? null,
    }
  } catch (e) {
    console.error(`[${label}] cart completion error:`, cartId, e)
    return null
  }
}
