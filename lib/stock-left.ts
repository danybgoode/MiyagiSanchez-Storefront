/**
 * Is there anything left to sell? Three answers, because "could not read it" is not "sold out".
 *
 * Stock lives in Medusa. A product without tracked stock (a service, a file) or one sold on back order never runs out.
 */
export type StockLeft = 'left' | 'sold_out' | 'unknown'

export function stockLeft(
  listing: { manage_inventory?: boolean; allow_backorder?: boolean; available_quantity?: number | null } | null,
): StockLeft {
  if (!listing) return 'unknown'
  if (!listing.manage_inventory || listing.allow_backorder) return 'left'
  if (typeof listing.available_quantity !== 'number') return 'unknown'
  return listing.available_quantity > 0 ? 'left' : 'sold_out'
}
