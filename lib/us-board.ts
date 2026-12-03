import { isShopClaimed } from './claim'

/**
 * us-board decision 4 (Daniel, 2026-12-03): the US board shows only shops a maker runs. Unclaimed shops imported from
 * the web (two on 2026-12-03: Concrete Garden Candles, Curated Basics) are hidden from 9 December 2026 unless their
 * owner claims them first. A date rule, not an admin step: claiming brings the shop back on its own.
 *
 * Midnight US Eastern on 9 Dec = 05:00 UTC.
 */
export const UNCLAIMED_US_HIDDEN_FROM = Date.parse('2026-12-09T05:00:00Z')

type ShopLike = { clerk_user_id?: string | null } | null | undefined

/** True when this US shop must not show on the US board (or its own page) at `now`. */
export function hiddenFromUsBoard(market: string | null | undefined, shop: ShopLike, now: number = Date.now()): boolean {
  if (market !== 'us' || now < UNCLAIMED_US_HIDDEN_FROM || !shop) return false
  return !isShopClaimed(shop)
}

/** Drop listings from hidden US shops; `removed` lets a caller keep its total honest. */
export function withoutHiddenUsShops<T extends { shop?: ShopLike }>(market: string | null | undefined, listings: T[], now: number = Date.now()): { listings: T[]; removed: number } {
  const kept = listings.filter((l) => !hiddenFromUsBoard(market, l.shop, now))
  return { listings: kept, removed: listings.length - kept.length }
}
