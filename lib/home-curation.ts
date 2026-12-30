import type { Listing } from './types'
import { CATEGORIES } from './types'
import { CACHE } from './cache-policy'
import { isShopClaimed } from './claim'

/**
 * Homepage Polish — Dirección B · Sprint 2: the curation + category-count logic,
 * kept in a next-free seam so a pure-logic Playwright `api` spec
 * (`e2e/home-curation.spec.ts`) proves the rules without network/auth. The cached
 * Medusa wrappers in `lib/listings.ts` (`getCuratedListings`, `getFeaturedListing`,
 * `getCategoryCounts`) import these — this module never imports `next/*`.
 *
 * Sprint 3 (S3.1) adds a deterministic per-ISR-window shuffle of the UNPINNED grid
 * remainder (`windowSeed` + `seededShuffle`, threaded into `curateGrid`): the order
 * is stable within a revalidate window (so the static `/` HTML serves everyone with
 * no hydration mismatch) yet rotates across windows.
 *
 * 2026-12-11 (Daniel): pins rotate too. Pins decide WHICH items are in the Selección; the order and the Destacado
 * change once a day (`daySeed`). Before this, 15 pins set in August filled all 12 slots and outranked the daily
 * rotation from us-board S1.2, so the Mexico home never moved. Without a seed the legacy rank order is kept.
 */

/**
 * Curation window: an unpinned listing older than this is excluded. Was 14 (us-board S1.2): with only the freshest
 * 24 in the pool and a two-week cutoff, a quiet fortnight left nothing but the admin's hand-moved pins, so the front
 * page went stale. 90 days plus the daily rotation below keeps it moving without anyone touching it.
 */
export const MAX_AGE_DAYS = 90
/** A timestamp badge shows only when the listing is younger than this. */
export const RECENT_HOURS = 48
/** Default Selección grid size (the floor: a thin board still auto-fills to here). */
export const GRID_SIZE = 4
/** Hard cap on Selección grid cards (Destacado + grid ≤ 12) — a runaway guard. */
export const GRID_CAP = 11
/**
 * The ISR revalidate window in ms, mirrored from the cache-policy SSOT
 * (`CACHE.LISTING`, seconds). The homepage's own `export const revalidate` is a
 * static literal that tracks the *same* SSOT (Next requires `revalidate` to be
 * statically analyzable, so it can't import this) — so the shuffle cadence matches
 * the homepage's ISR cadence as long as both track `CACHE.LISTING`. The per-window
 * shuffle seed buckets time by this window.
 */
export const REVALIDATE_MS = CACHE.LISTING * 1000

/**
 * The current ISR time-bucket — `floor(now / REVALIDATE_MS)`. Stable within a
 * revalidate window (same value for every render of the same static HTML, so no
 * hydration mismatch) and increments at each window boundary (so the shuffle
 * rotates). This is the deterministic seed for `seededShuffle`.
 */
export function windowSeed(now: number): number {
  return Math.floor(now / REVALIDATE_MS)
}

/** The calendar-day bucket (UTC): the featured pick changes once a day, not on every 60 s revalidate. */
export function daySeed(now: number): number {
  return Math.floor(now / 86_400_000)
}

/** Deterministic 32-bit PRNG (mulberry32). Same seed ⇒ same stream — no global state. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A non-mutating, seeded Fisher–Yates shuffle: returns a new array, leaves the input
 * untouched, and is fully determined by `seed` (same seed ⇒ identical permutation,
 * different seed ⇒ a different one). Used to rotate the unpinned grid remainder per
 * ISR window.
 */
export function seededShuffle<T>(arr: readonly T[], seed: number): T[] {
  const out = arr.slice()
  const rand = mulberry32(seed)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

/** Pinned = the seller/admin set `metadata.featured = true` on the Medusa product. */
export function isPinned(l: Listing): boolean {
  return l.metadata?.featured === true
}

/**
 * The admin-chosen order for a pin (`metadata.featured_rank`, asc; 1 shows first).
 * Unranked pins sort last among pins → fall back to fresh order. Non-pins → Infinity.
 */
export function featuredRank(l: Listing): number {
  if (!isPinned(l)) return Infinity // a stale rank on an unpinned listing is not a pin order
  const r = l.metadata?.featured_rank
  return typeof r === 'number' && Number.isFinite(r) ? r : Infinity
}

/**
 * Merge listing lists into one, deduped by `id` (first occurrence wins),
 * non-mutating. The Selección pool (S2.2) unions the freshest-24 fetch with the
 * explicit `?featured=true` pin fetch so a pin renders no matter how old it is;
 * order is irrelevant here because `pickFeatured` / `curateGrid` re-sort.
 */
export function unionById(...lists: Listing[][]): Listing[] {
  const seen = new Set<string>()
  const out: Listing[] = []
  for (const list of lists) {
    for (const l of list) {
      if (!seen.has(l.id)) {
        seen.add(l.id)
        out.push(l)
      }
    }
  }
  return out
}

function ageMs(createdAt: string, now: number): number {
  return now - new Date(createdAt).getTime()
}

/**
 * What the Mexico home may show (Daniel, 2026-12-30): a photo, and a shop somebody has claimed, since nobody can buy from
 * an unclaimed import. Those shops keep their own pages and stay in search. Applies to pins too.
 */
export function onMexicoHome(l: Listing): boolean {
  return (l.images?.length ?? 0) > 0 && isShopClaimed(l.shop)
}

/**
 * Qualifies for the Selección. Every listing must be active/published with ≥1 image
 * (no broken Destacado). A **pin is authoritative** past there: it qualifies
 * regardless of price (the "Sin precio" events/agenda/art the admin curates) and
 * regardless of freshness — so the admin's hand-curation always renders. An UNPINNED
 * listing still needs a price AND must be fresh (within MAX_AGE_DAYS).
 */
export function isQualifying(l: Listing, now: number): boolean {
  const active = l.status === 'active' || l.status === 'published'
  const hasImage = (l.images?.length ?? 0) > 0
  if (!active || !hasImage) return false
  if (isPinned(l)) return true // a pin overrides BOTH the price and the freshness gates
  const hasPrice = l.price_cents != null
  if (!hasPrice) return false
  // The age limit kept stale imports out. A claimed shop's product is on sale until its owner says otherwise.
  if (isShopClaimed(l.shop)) return true
  return ageMs(l.created_at, now) <= MAX_AGE_DAYS * DAY_MS
}

/**
 * Sort: pinned first, then (among pins) by the admin's `featured_rank` asc, then
 * freshest (created_at desc) as the tie-break / unranked fallback. Stable,
 * non-mutating. So the admin order on `/admin/seleccion` drives the Selección.
 */
function byPinnedThenFresh(a: Listing, b: Listing): number {
  const pa = isPinned(a) ? 1 : 0
  const pb = isPinned(b) ? 1 : 0
  if (pa !== pb) return pb - pa
  if (pa === 1 && pb === 1) {
    const ra = featuredRank(a)
    const rb = featuredRank(b)
    if (ra !== rb) return ra - rb
  }
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
}

/**
 * Sort by id before a seeded shuffle, so the permutation depends on the seed alone and not on the order the
 * catalog happened to return (a reordered fetch would otherwise reshuffle the page mid-window).
 */
function byId(a: Listing, b: Listing): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * The featured pick. Without a `seed`: the lowest-rank pin, else the freshest qualifying listing (legacy order).
 * With a `seed` (the page passes `daySeed(now)`): a daily pick among the pins when there are any, otherwise among
 * everything qualifying. A pin still beats an unpinned listing; it no longer holds the spot forever.
 * `null` when nothing qualifies.
 */
export function pickFeatured(listings: Listing[], now: number, seed?: number): Listing | null {
  const qualifying = listings.filter(l => isQualifying(l, now)).sort(byPinnedThenFresh)
  if (seed === undefined || qualifying.length === 0) return qualifying[0] ?? null
  const pins = qualifying.filter(isPinned)
  return seededShuffle((pins.length > 0 ? pins : qualifying).sort(byId), seed)[0] ?? null
}

/** Keep the first listing of each shop (us-board S1.2: one item per shop, so one big import can't fill the board). */
export function onePerShop(listings: Listing[], taken: Iterable<string> = []): Listing[] {
  const seen = new Set(taken)
  return listings.filter(l => {
    if (!l.shop_id) return true
    if (seen.has(l.shop_id)) return false
    seen.add(l.shop_id)
    return true
  })
}

/**
 * The grid card count: grows to fit **every** remaining qualifying pin (after the
 * excluded Destacado, so the admin's full curation always renders), floored at
 * GRID_SIZE so a thin board still auto-fills, and capped at GRID_CAP as a runaway
 * guard. Pass the result as `n` to `curateGrid` — pins sort first there, so
 * `n >= remainingPins` guarantees no pin is ever sliced off.
 */
export function curatedGridSize(listings: Listing[], now: number, excludeId?: string): number {
  const remainingPins = listings.filter(
    l => isQualifying(l, now) && l.id !== excludeId && isPinned(l),
  ).length
  return Math.min(GRID_CAP, Math.max(GRID_SIZE, remainingPins))
}

/**
 * The curated grid: qualifying listings, pinned-first then freshest, excluding the
 * featured card (`excludeId`) so it never appears twice, sliced to `n`.
 *
 * When `seed` is given, the **pins still lead**, but in an order reshuffled once a day (`daySeed(now)`, the same
 * bucket as the Destacado), so when there are more pins than slots a different set shows each day. The **unpinned
 * remainder is shuffled by `seed`** (the page passes `windowSeed(now)`), one item per shop. Without a `seed`, the
 * legacy rank-then-freshest order is preserved unchanged.
 */
export function curateGrid(
  listings: Listing[],
  now: number,
  n = GRID_SIZE,
  excludeId?: string,
  seed?: number,
  featuredShopId?: string,
): Listing[] {
  const qualifying = listings.filter(l => isQualifying(l, now) && l.id !== excludeId)
  if (seed === undefined) {
    return qualifying.sort(byPinnedThenFresh).slice(0, n)
  }
  const pinned = seededShuffle(qualifying.filter(isPinned).sort(byId), daySeed(now))
  // One per shop among the auto-filled slots, never repeating a shop a pin or the featured card already shows.
  const taken = [...pinned.map(l => l.shop_id), ...(featuredShopId ? [featuredShopId] : [])].filter(Boolean) as string[]
  const unpinned = onePerShop(seededShuffle(qualifying.filter(l => !isPinned(l)).sort(byId), seed), taken)
  return [...pinned, ...unpinned].slice(0, n)
}

/** Whether a listing is young enough to show its timestamp badge (< RECENT_HOURS). */
export function isRecentForBadge(createdAt: string, now: number): boolean {
  return ageMs(createdAt, now) < RECENT_HOURS * HOUR_MS
}

/** Whether a listing published within the last 24h earns the "Nuevo hoy" badge
 * (S3.2, Recién llegado row) — a tighter, distinct window from `isRecentForBadge`'s
 * 48h Selección-grid timestamp badge. */
export function isNewToday(createdAt: string, now: number): boolean {
  return ageMs(createdAt, now) < 24 * HOUR_MS
}

/**
 * Filters `ids` out of `listings` — the dedupe primitive for a second row that must
 * never repeat a listing another row already surfaced (S3.2: Recién llegado vs
 * Selección). Distinct from `unionById`, which merges two pools together rather
 * than excluding one from another.
 */
export function excludeIds<T extends { id: string }>(listings: T[], ids: string[]): T[] {
  const exclude = new Set(ids)
  return listings.filter(l => !exclude.has(l.id))
}

/** The backend's own page cap for `/store/listings`. */
export const COUNT_PAGE_SIZE = 100
/** 5,000 listings: far above today's catalog (~125), low enough that a wrong answer can never loop. */
export const COUNT_MAX_PAGES = 50

/** Count listings per category by walking the catalog's pages, stopping at the first page that is not full. */
export async function countByCategory<T extends { id: string; category?: string | null }>(
  readPage: (page: number) => Promise<readonly T[]>,
  /** What counts. Separate from the read: filtering inside `readPage` would make a full page look like the last one. */
  keep: (l: T) => boolean = () => true,
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  const seen = new Set<string>()
  for (let page = 1; page <= COUNT_MAX_PAGES; page++) {
    const rows = await readPage(page)
    for (const l of rows) {
      // A listing published mid-walk shifts the pages and can repeat one; it still counts once.
      if (!l.category || seen.has(l.id) || !keep(l)) continue
      seen.add(l.id)
      counts[l.category] = (counts[l.category] ?? 0) + 1
    }
    if (rows.length < COUNT_PAGE_SIZE) break
  }
  return counts
}

export type CategoryCount = { key: string; label: string; icon: string; count: number }

/**
 * Projects a category→count map onto CATEGORIES, dropping every category with no
 * active listing and preserving CATEGORIES order. Drives the "Categorías con vida"
 * module — buyers never see an empty category.
 */
export function liveCategoryCounts(counts: Record<string, number>): CategoryCount[] {
  return CATEGORIES.flatMap(cat => {
    const count = counts[cat.key] ?? 0
    return count >= 1 ? [{ key: cat.key, label: cat.label, icon: cat.icon, count }] : []
  })
}
