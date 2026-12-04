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

// ── The board rule (us-board S2.5) ────────────────────────────────────────────

type BoardShop = { clerk_user_id?: string | null; metadata?: unknown } | null | undefined

/** When the maker confirmed that what they sell was made, designed or found by a person; null = not yet. */
export function boardRuleAcceptedAt(metadata: unknown): string | null {
  const at = (metadata as { settings?: { board_rule?: { accepted_at?: unknown } | null } | null } | null | undefined)?.settings?.board_rule?.accepted_at
  return typeof at === 'string' && Number.isFinite(Date.parse(at)) ? at : null
}

/**
 * What a save of `settings.board_rule` stores: the SERVER's time on the first yes, and the first time kept after that.
 * Anything that is not a yes stores nothing new, so a client can neither date a confirmation nor undo one.
 */
export function nextBoardRule(requested: unknown, metadata: unknown, now: Date = new Date()): { accepted_at: string } | null {
  const already = boardRuleAcceptedAt(metadata)
  if (already) return { accepted_at: already }
  return (requested as { accepted?: unknown } | null)?.accepted === true ? { accepted_at: now.toISOString() } : null
}

/**
 * True when this shop's items must not show on the SHARED US board: hidden altogether (above), or its maker has not
 * confirmed the rule. The shop's own booth and its item pages stay open either way. One gate here instead of a checkbox
 * on every way to publish (wizard, builder, import, agent, bulk…), where the next new way would forget it.
 */
export function offUsBoard(market: string | null | undefined, shop: BoardShop, now: number = Date.now()): boolean {
  if (market !== 'us' || !shop) return false
  // An unclaimed import has nobody to confirm anything: decision 4's date is its only rule.
  if (!isShopClaimed(shop)) return hiddenFromUsBoard(market, shop, now)
  return boardRuleAcceptedAt(shop.metadata) === null
}

/** Drop listings that are off the shared US board; `removed` lets a caller keep its total honest. */
export function withoutHiddenUsShops<T extends { shop?: BoardShop }>(market: string | null | undefined, listings: T[], now: number = Date.now()): { listings: T[]; removed: number } {
  const kept = listings.filter((l) => !offUsBoard(market, l.shop, now))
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

/** The shared catalog as an agent may see it: on the board, and from a shop that lets assistants read it. */
export function forAssistants<T extends { shop?: AgentShop }>(market: string | null | undefined, listings: T[], now: number = Date.now()): { listings: T[]; removed: number } {
  const kept = listings.filter((l) => !offUsBoard(market, l.shop, now) && !hiddenFromAssistants(market, l.shop, now))
  return { listings: kept, removed: listings.length - kept.length }
}

// ── Paging a filtered catalog ─────────────────────────────────────────────────

const CATALOG_PAGE = 100
const CATALOG_MAX_PAGES = 50

/**
 * One page of the US board. The backend pages BEFORE these rules apply, so filtering a page it already cut gave half
 * empty pages and a total that counted items nobody could see ("total: 2" over an empty list, 2026-12-03). Read the
 * matching catalog whole, drop what is off the board, then cut the page. `readPage` throws to refuse: a page that could
 * not be read is never the end of the catalog.
 */
export async function boardPage<T extends { id: string }>(
  readPage: (page: number, limit: number) => Promise<readonly T[]>,
  keep: (listings: T[]) => T[],
  page: number,
  size: number,
): Promise<{ listings: T[]; total: number }> {
  const all = new Map<string, T>()
  for (let p = 1; p <= CATALOG_MAX_PAGES; p++) {
    const rows = await readPage(p, CATALOG_PAGE)
    for (const l of rows) if (!all.has(l.id)) all.set(l.id, l)
    if (rows.length < CATALOG_PAGE) break
  }
  const kept = keep([...all.values()])
  return { listings: kept.slice((page - 1) * size, page * size), total: kept.length }
}
