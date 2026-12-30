import 'server-only'
/**
 * One product, wherever it is sold: on the marketplace, or only in its own shop.
 *
 * `getListing` alone answers "not found" for a product a shop never put on the marketplace. Anything that happens
 * around a sale (payment links, messages, downloads) must use this, or a shop-only sale is taken in silence.
 */
import { getListing, getOwnedShopListing, readOwnedShopListingFresh } from '@/lib/listings'
import { admittedOwnerShopSlug } from '@/lib/cart'
import { resolveCheckoutListing } from '@/lib/checkout-listing'
import { stockLeft, type StockLeft } from '@/lib/stock-left'
import type { MarketCode } from '@/lib/markets'
import type { Listing } from '@/lib/types'

export async function getSellableListing(id: string, market: MarketCode = 'mx'): Promise<Listing | null> {
  const found = await resolveCheckoutListing<Listing>(id, market, {
    marketplace: getListing,
    ownerShopSlug: admittedOwnerShopSlug,
    owned: getOwnedShopListing,
  })
  return found.kind === 'absent' ? null : found.listing
}

/** What is left right now, read past the page cache: a cached count would still include the unit just sold. */
export async function readStockLeft(id: string, market: MarketCode): Promise<StockLeft> {
  try {
    const slug = await admittedOwnerShopSlug(id, market)
    return stockLeft(slug ? await readOwnedShopListingFresh(slug, id) : null)
  } catch {
    return 'unknown'
  }
}
