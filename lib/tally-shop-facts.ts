/**
 * lib/tally-shop-facts.ts
 *
 * The plain facts per claimed shop that tally (the owner's private analytics app) reads through
 * `GET /api/internal/tally/shops`: when it opened, what is live, when a buyer wrote, when an order was paid. Dates and
 * public slugs only: never a buyer, an email, a message or an amount. What the numbers MEAN is decided in tally.
 *
 * Pure: the route reads, this shapes. `orders: null` is "could not be read", never "no orders" (AGENTS.md: known-absent
 * and unavailable are different facts).
 */
export type FactShop = { id: string; slug: string | null; clerk_user_id: string | null; created_at: string }
export type FactListing = { shop_id: string | null; status: string | null; created_at: string }
export type FactConversation = {
  shop_id: string | null
  buyer_clerk_user_id: string | null
  seller_clerk_user_id: string | null
  created_at: string
}

export type ShopFacts = {
  slug: string
  opened_at: string
  /** When each listing that is live now was created, oldest first. */
  live: string[]
  /** Each conversation a buyer opened; `by` is the slug of the buyer's own shop, so tally can drop our own accounts. */
  conversations: Array<{ at: string; by: string | null }>
  orders: string[] | null
}

const byTime = (a: string, b: string) => Date.parse(a) - Date.parse(b)

export function shopFacts(
  shops: FactShop[],
  listings: FactListing[],
  conversations: FactConversation[],
  orders: Map<string, string[] | null>,
): ShopFacts[] {
  const slugOfOwner = new Map(shops.filter((s) => s.clerk_user_id && s.slug).map((s) => [s.clerk_user_id!, s.slug!]))
  return shops
    .filter((s): s is FactShop & { slug: string; clerk_user_id: string } => Boolean(s.slug && s.clerk_user_id))
    .map((s) => ({
      slug: s.slug,
      opened_at: s.created_at,
      live: listings.filter((l) => l.shop_id === s.id && l.status === 'active').map((l) => l.created_at).sort(byTime),
      conversations: conversations
        // A shop writing to itself is a test, not a buyer.
        .filter((c) => c.shop_id === s.id && c.buyer_clerk_user_id && c.buyer_clerk_user_id !== s.clerk_user_id)
        .map((c) => ({ at: c.created_at, by: slugOfOwner.get(c.buyer_clerk_user_id!) ?? null }))
        .sort((a, b) => byTime(a.at, b.at)),
      orders: orders.get(s.slug)?.slice().sort(byTime) ?? null,
    }))
}
