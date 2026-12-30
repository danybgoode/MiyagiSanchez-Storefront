/**
 * Where an agent's "give me a payment link" goes — the decision, with no I/O.
 *
 * `cart`: nothing left to ask, so the answer is the provider's own payment link on a real Medusa cart.
 * `page`: a person still has to choose (delivery, dates) or prove who they are (an accepted offer belongs to the
 *         signed-in buyer who made it), so the answer is our checkout page. Charging a boxed product here would take
 *         the money with no address behind it.
 */
export type AgentCheckoutTarget = 'cart' | 'page'

export function agentCheckoutTarget(input: { listingType: string | null; seatedEvent: boolean; offerId?: string | null }): AgentCheckoutTarget {
  if (input.offerId) return 'page'
  return input.listingType === 'digital' || input.seatedEvent ? 'cart' : 'page'
}

export function checkoutPageUrl(origin: string, input: { listingId: string; provider: string; offerId?: string | null }): string {
  const url = new URL('/checkout', origin)
  url.searchParams.set('listingId', input.listingId)
  url.searchParams.set('market', 'mx')
  url.searchParams.set('provider', input.provider)
  if (input.offerId) url.searchParams.set('offerId', input.offerId)
  return url.toString()
}
