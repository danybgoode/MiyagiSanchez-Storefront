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

// ── AI assistants (us-board decision 5) ───────────────────────────────────────

/** `settings.ai_access.assistants` on the shop. The Backend's public projection passes only this one key through. */
export const AI_ACCESS_KEY = 'ai_access'

/**
 * May an AI assistant read this shop? In the US each shop chooses, and the answer is no until it says yes: only the
 * exact boolean `true` opens it, so a missing, malformed or not-yet-synced setting stays closed. Mexico is unchanged.
 */
export function assistantsMayRead(market: string | null | undefined, shop: { metadata?: unknown } | null | undefined): boolean {
  if (market !== 'us') return true
  const meta = shop?.metadata as { settings?: { ai_access?: { assistants?: unknown } | null } | null } | null | undefined
  return meta?.settings?.[AI_ACCESS_KEY]?.assistants === true
}

type AgentShop = { clerk_user_id?: string | null; metadata?: unknown } | null | undefined

/** What an agent surface (UCP, MCP) must not show: a shop off the US board, or one that has not opted in. */
export function hiddenFromAssistants(market: string | null | undefined, shop: AgentShop, now: number = Date.now()): boolean {
  return hiddenFromUsBoard(market, shop, now) || !assistantsMayRead(market, shop)
}

export function forAssistants<T extends { shop?: AgentShop }>(market: string | null | undefined, listings: T[], now: number = Date.now()): { listings: T[]; removed: number } {
  const kept = listings.filter((l) => !hiddenFromAssistants(market, l.shop, now))
  return { listings: kept, removed: listings.length - kept.length }
}
