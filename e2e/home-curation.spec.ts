import { expect, test } from '@playwright/test'
import {
  isPinned,
  isQualifying,
  pickFeatured,
  curateGrid,
  curatedGridSize,
  featuredRank,
  isRecentForBadge,
  isNewToday,
  excludeIds,
  liveCategoryCounts,
  seededShuffle,
  windowSeed,
  daySeed,
  onePerShop,
  countByCategory,
  COUNT_PAGE_SIZE,
  COUNT_MAX_PAGES,
  unionById,
  GRID_SIZE,
  GRID_CAP,
  MAX_AGE_DAYS,
  RECENT_HOURS,
  REVALIDATE_MS,
} from '../lib/home-curation'
import { CATEGORIES } from '../lib/types'
import type { Listing } from '../lib/types'

/**
 * Homepage Polish — Dirección B · Sprint 2: the curation + count rules live in the
 * next-free `lib/home-curation.ts` seam, so this proves them without network/auth —
 * the homepage's `getCuratedListings` / `getFeaturedListing` / `getCategoryCounts`
 * wrappers only add the Medusa fetch around this logic.
 */

const NOW = Date.parse('2026-06-12T12:00:00Z')
const DAY = 86_400_000
const HOUR = 3_600_000

// Minimal Listing factory — only the fields the curation logic reads.
function makeListing(p: Partial<Listing> & { id: string }): Listing {
  return {
    id: p.id,
    // A shop per listing unless the test says otherwise: one-per-shop (us-board S1.2) must not collapse other rules.
    shop_id: p.shop_id ?? `shop_${p.id}`,
    medusa_product_id: p.id,
    title: p.title ?? 'Test listing',
    description: null,
    price_cents: p.price_cents !== undefined ? p.price_cents : 10000,
    currency: 'MXN',
    condition: p.condition ?? 'good',
    listing_type: 'product',
    category: p.category ?? 'otros',
    collections: p.collections ?? [],
    state: null,
    municipio: null,
    location: p.location ?? 'CDMX',
    metadata: p.metadata ?? {},
    images: p.images ?? [{ url: 'https://img/x.jpg' }],
    tags: [],
    status: p.status ?? 'active',
    source_platform: null,
    source_url: null,
    views: 0,
    created_at: p.created_at ?? new Date(NOW - HOUR).toISOString(),
  } as Listing
}

const fresh = makeListing({ id: 'fresh', created_at: new Date(NOW - 2 * DAY).toISOString() })
const stale = makeListing({ id: 'stale', created_at: new Date(NOW - (MAX_AGE_DAYS + 5) * DAY).toISOString() })
const pinnedStale = makeListing({
  id: 'pinned',
  created_at: new Date(NOW - (MAX_AGE_DAYS + 30) * DAY).toISOString(),
  metadata: { featured: true },
})
const noImage = makeListing({ id: 'no-image', images: [] })
const noPrice = makeListing({ id: 'no-price', price_cents: null })
const draft = makeListing({ id: 'draft', status: 'draft' })

test.describe('home-curation · qualifying rule', () => {
  test('a fresh active listing with image + price qualifies', () => {
    expect(isQualifying(fresh, NOW)).toBe(true)
  })

  test('a >14-day UNPINNED listing is excluded (cold-start, not recency)', () => {
    expect(isQualifying(stale, NOW)).toBe(false)
    expect(curateGrid([fresh, stale], NOW).map(l => l.id)).not.toContain('stale')
    expect(pickFeatured([stale], NOW)).toBeNull()
  })

  test('a PINNED listing qualifies even past the 14-day cutoff', () => {
    expect(isPinned(pinnedStale)).toBe(true)
    expect(isQualifying(pinnedStale, NOW)).toBe(true)
  })

  test('no image or no price disqualifies', () => {
    expect(isQualifying(noImage, NOW)).toBe(false)
    expect(isQualifying(noPrice, NOW)).toBe(false)
  })

  test('a non-active (draft) listing is excluded', () => {
    expect(isQualifying(draft, NOW)).toBe(false)
  })
})

test.describe('home-curation · pins authoritative over price (S1.1)', () => {
  // A pinned "Sin precio" listing (event / agenda / art) the admin ranks #1.
  const pinnedNoPrice = makeListing({
    id: 'pinned-no-price',
    price_cents: null,
    metadata: { featured: true, featured_rank: 1 },
  })
  const pinnedNoImage = makeListing({
    id: 'pinned-no-image',
    images: [],
    metadata: { featured: true, featured_rank: 1 },
  })
  const pinnedDraft = makeListing({
    id: 'pinned-draft',
    status: 'draft',
    metadata: { featured: true, featured_rank: 1 },
  })

  test('a PINNED no-price listing qualifies and is the Destacado at rank 1', () => {
    expect(isQualifying(pinnedNoPrice, NOW)).toBe(true)
    expect(pickFeatured([fresh, pinnedNoPrice], NOW)?.id).toBe('pinned-no-price')
  })

  test('an UNPINNED no-price listing is still excluded', () => {
    expect(isQualifying(noPrice, NOW)).toBe(false)
    expect(curateGrid([fresh, noPrice], NOW).map(l => l.id)).not.toContain('no-price')
  })

  test('a PINNED no-image listing is still excluded (no broken Destacado)', () => {
    expect(isQualifying(pinnedNoImage, NOW)).toBe(false)
    expect(pickFeatured([fresh, pinnedNoImage], NOW)?.id).toBe('fresh')
  })

  test('a PINNED non-active (draft) listing is still excluded', () => {
    expect(isQualifying(pinnedDraft, NOW)).toBe(false)
  })
})

test.describe('home-curation · grid grows to all pins (S1.2)', () => {
  // N pins ranked 1..N, rank 1 freshest so it's the Destacado.
  function makePins(count: number): Listing[] {
    return Array.from({ length: count }, (_, i) =>
      makeListing({
        id: `pin-${i + 1}`,
        created_at: new Date(NOW - (i + 1) * HOUR).toISOString(),
        metadata: { featured: true, featured_rank: i + 1 },
      }))
  }
  const SEED = windowSeed(NOW)

  test('curatedGridSize is floored at GRID_SIZE and capped at GRID_CAP', () => {
    expect(curatedGridSize([], NOW)).toBe(GRID_SIZE) // no pins → floor (auto-fill)
    expect(curatedGridSize(makePins(2), NOW)).toBe(GRID_SIZE) // 2 pins < floor
    expect(curatedGridSize(makePins(7), NOW)).toBe(7) // between floor and cap
    expect(curatedGridSize(makePins(15), NOW)).toBe(GRID_CAP) // above cap
  })

  test('curatedGridSize excludes the Destacado from the pin count', () => {
    const pool = makePins(8)
    const featured = pickFeatured(pool, NOW)
    expect(featured?.id).toBe('pin-1')
    expect(curatedGridSize(pool, NOW, featured?.id)).toBe(7) // 8 pins − Destacado
  })

  test('6 pins ⇒ Destacado + all 5 remaining (daily order, 2026-12-11)', () => {
    const pool = makePins(6)
    const featured = pickFeatured(pool, NOW, daySeed(NOW))
    const n = curatedGridSize(pool, NOW, featured?.id)
    const grid = curateGrid(pool, NOW, n, featured?.id, SEED)
    expect([featured!.id, ...grid.map(l => l.id)].sort()).toEqual(makePins(6).map(l => l.id).sort()) // every pin shows once
    expect(grid.map(l => l.id)).not.toContain(featured!.id) // Destacado never repeats
  })

  test('fewer pins ⇒ auto-fill brings the grid up to GRID_SIZE, pin leads', () => {
    const pins = makePins(2)
    const fillers = Array.from({ length: 6 }, (_, i) =>
      makeListing({ id: `f${i}`, created_at: new Date(NOW - (i + 10) * HOUR).toISOString() }))
    const pool = [...pins, ...fillers]
    const featured = pickFeatured(pool, NOW)
    expect(featured?.id).toBe('pin-1')
    const n = curatedGridSize(pool, NOW, featured?.id)
    expect(n).toBe(GRID_SIZE) // 1 remaining pin < floor → 4
    const grid = curateGrid(pool, NOW, n, featured?.id, SEED)
    expect(grid.length).toBe(GRID_SIZE)
    expect(grid[0].id).toBe('pin-2') // the remaining pin leads, then auto-filled fillers
    expect(grid.slice(1).every(l => !isPinned(l))).toBe(true)
  })

  test('the cap holds at GRID_CAP — a 13th pin is dropped', () => {
    const pool = makePins(13)
    const featured = pickFeatured(pool, NOW)
    const n = curatedGridSize(pool, NOW, featured?.id)
    expect(n).toBe(GRID_CAP) // 12 remaining, capped at 11
    const grid = curateGrid(pool, NOW, n, featured?.id, SEED)
    expect(grid.length).toBe(GRID_CAP)
    expect(grid.every(isPinned)).toBe(true)
    expect(new Set([featured!.id, ...grid.map(l => l.id)]).size).toBe(12) // one pin waits for another day
  })

  test('the unpinned remainder still rotates across windows (shuffle unchanged)', () => {
    // 2 pins + a wide unpinned tail at a grown grid size → tail order varies by window.
    const pins = makePins(2)
    const fillers = Array.from({ length: 9 }, (_, i) =>
      makeListing({ id: `f${i}`, created_at: new Date(NOW - (i + 10) * HOUR).toISOString() }))
    const pool = [...pins, ...fillers]
    const featured = pickFeatured(pool, NOW)
    const n = curatedGridSize(pool, NOW, featured?.id)
    const tail = (seed: number) =>
      curateGrid(pool, NOW, n, featured?.id, seed).slice(1).map(l => l.id).join(',')
    const orders = new Set<string>()
    for (let bucket = 0; bucket < 12; bucket++) orders.add(tail(bucket))
    expect(orders.size).toBeGreaterThan(1)
  })
})

test.describe('home-curation · featured + grid', () => {
  test('a pinned listing is the featured pick over a fresher unpinned one', () => {
    const f = pickFeatured([fresh, pinnedStale], NOW)
    expect(f?.id).toBe('pinned')
  })

  test('with no pin, the freshest qualifying listing is featured', () => {
    const older = makeListing({ id: 'older', created_at: new Date(NOW - 5 * DAY).toISOString() })
    expect(pickFeatured([older, fresh], NOW)?.id).toBe('fresh')
  })

  test('the grid never repeats the featured card', () => {
    const pool = [pinnedStale, fresh, makeListing({ id: 'b', created_at: new Date(NOW - 3 * DAY).toISOString() })]
    const featured = pickFeatured(pool, NOW)
    const grid = curateGrid(pool, NOW, 4, featured?.id)
    expect(featured?.id).toBe('pinned')
    expect(grid.map(l => l.id)).not.toContain(featured?.id)
  })

  test('the grid is capped at n', () => {
    const pool = Array.from({ length: 8 }, (_, i) =>
      makeListing({ id: `g${i}`, created_at: new Date(NOW - (i + 1) * HOUR).toISOString() }))
    expect(curateGrid(pool, NOW, 4).length).toBe(4)
  })
})

test.describe('home-curation · featured_rank (admin order)', () => {
  // Two pins, OLDER one ranked first → rank must beat created_at within the pin group.
  const pinRank1Old = makeListing({
    id: 'pin-rank-1',
    created_at: new Date(NOW - 100 * DAY).toISOString(),
    metadata: { featured: true, featured_rank: 1 },
  })
  const pinRank2New = makeListing({
    id: 'pin-rank-2',
    created_at: new Date(NOW - 50 * DAY).toISOString(),
    metadata: { featured: true, featured_rank: 2 },
  })

  test('featuredRank reads the metadata; non-pins / unranked → Infinity', () => {
    expect(featuredRank(pinRank1Old)).toBe(1)
    expect(featuredRank(fresh)).toBe(Infinity)
    expect(featuredRank(pinnedStale)).toBe(Infinity) // pinned but no rank
  })

  test('a lower featured_rank sorts first, regardless of created_at', () => {
    expect(pickFeatured([pinRank2New, pinRank1Old], NOW)?.id).toBe('pin-rank-1')
    expect(curateGrid([pinRank2New, pinRank1Old], NOW).map(l => l.id)).toEqual(['pin-rank-1', 'pin-rank-2'])
  })

  test('the lowest-rank pin is the featured pick; the next-rank leads the grid', () => {
    const pool = [fresh, pinRank2New, pinRank1Old]
    const featured = pickFeatured(pool, NOW)
    expect(featured?.id).toBe('pin-rank-1')
    expect(curateGrid(pool, NOW, 4, featured?.id)[0].id).toBe('pin-rank-2')
  })

  test('an unranked pin falls back to fresh order, but still beats unpinned', () => {
    // pinnedStale has no rank (Infinity) → sorts after ranked pins, before unpinned fresh.
    const pool = [fresh, pinnedStale, pinRank1Old]
    expect(curateGrid(pool, NOW).map(l => l.id)).toEqual(['pin-rank-1', 'pinned', 'fresh'])
  })

  test('unpinned ordering is unchanged (freshest first)', () => {
    const a = makeListing({ id: 'a', created_at: new Date(NOW - 1 * DAY).toISOString() })
    const b = makeListing({ id: 'b', created_at: new Date(NOW - 3 * DAY).toISOString() })
    expect(curateGrid([b, a], NOW).map(l => l.id)).toEqual(['a', 'b'])
  })
})

test.describe('home-curation · recent badge', () => {
  test('true under 48h, false at/after', () => {
    expect(isRecentForBadge(new Date(NOW - (RECENT_HOURS - 1) * HOUR).toISOString(), NOW)).toBe(true)
    expect(isRecentForBadge(new Date(NOW - (RECENT_HOURS + 1) * HOUR).toISOString(), NOW)).toBe(false)
  })
})

test.describe('home-curation · Nuevo hoy badge (S3.2)', () => {
  test('true under 24h, false at/after — a tighter window than the 48h recent badge', () => {
    expect(isNewToday(new Date(NOW - 23 * HOUR).toISOString(), NOW)).toBe(true)
    expect(isNewToday(new Date(NOW - 25 * HOUR).toISOString(), NOW)).toBe(false)
    expect(isNewToday(new Date(NOW - 24 * HOUR).toISOString(), NOW)).toBe(false) // boundary excluded
  })
})

test.describe('home-curation · excludeIds — Recién llegado dedupe (S3.2)', () => {
  test('drops listings whose id is in the exclude set, keeps the rest in order', () => {
    const pool = [fresh, stale, makeListing({ id: 'c' })]
    expect(excludeIds(pool, ['stale']).map(l => l.id)).toEqual(['fresh', 'c'])
  })

  test('an empty exclude list is a no-op', () => {
    const pool = [fresh, stale]
    expect(excludeIds(pool, []).map(l => l.id)).toEqual(['fresh', 'stale'])
  })

  test('excluding every id yields an empty array', () => {
    const pool = [fresh, stale]
    expect(excludeIds(pool, ['fresh', 'stale'])).toEqual([])
  })

  test('is non-mutating', () => {
    const pool = [fresh, stale]
    excludeIds(pool, ['stale'])
    expect(pool.map(l => l.id)).toEqual(['fresh', 'stale'])
  })
})

test.describe('home-curation · live category counts', () => {
  test('drops empty categories and keeps CATEGORIES order', () => {
    const counts: Record<string, number> = { autos: 3, electronica: 7 }
    const live = liveCategoryCounts(counts)
    expect(live.map(c => c.key)).toEqual(['autos', 'electronica'])
    expect(live.find(c => c.key === 'autos')?.count).toBe(3)
    // order follows CATEGORIES (autos precedes electronica there)
    const autosIdx = CATEGORIES.findIndex(c => c.key === 'autos')
    const elecIdx = CATEGORIES.findIndex(c => c.key === 'electronica')
    expect(autosIdx).toBeLessThan(elecIdx)
  })

  test('a zero count is dropped, never rendered as an empty category', () => {
    const live = liveCategoryCounts({ autos: 0, moda: 2 })
    expect(live.map(c => c.key)).toEqual(['moda'])
  })

  test('each live entry carries the Iconoir glyph name from CATEGORIES', () => {
    const live = liveCategoryCounts({ autos: 1 })
    expect(live[0].icon).toBe(CATEGORIES.find(c => c.key === 'autos')?.icon)
  })
})

test.describe('home-curation · per-window shuffle (S3.1)', () => {
  // A pool of 6 unpinned fresh listings (distinct ages so the no-seed order is total)
  // plus two pins ranked 1 & 2 — enough entropy that some windows reorder the tail.
  const unpinnedIds = ['u0', 'u1', 'u2', 'u3', 'u4', 'u5']
  const unpinned = unpinnedIds.map((id, i) =>
    makeListing({ id, created_at: new Date(NOW - (i + 1) * HOUR).toISOString() }))
  const pinA = makeListing({ id: 'pin-a', metadata: { featured: true, featured_rank: 1 } })
  const pinB = makeListing({ id: 'pin-b', metadata: { featured: true, featured_rank: 2 } })
  const pool = [...unpinned, pinA, pinB]
  const BIG = 100 // grab the whole ordering, not just the first GRID_SIZE

  test('windowSeed is stable within a window and increments across windows', () => {
    const base = 1_000 * REVALIDATE_MS // a window boundary
    expect(windowSeed(base)).toBe(windowSeed(base + REVALIDATE_MS - 1)) // same window
    expect(windowSeed(base + REVALIDATE_MS)).toBe(windowSeed(base) + 1) // next window
    expect(windowSeed(base + REVALIDATE_MS)).not.toBe(windowSeed(base))
  })

  test('seededShuffle is deterministic and non-mutating', () => {
    const input = [...unpinnedIds]
    expect(seededShuffle(input, 7)).toEqual(seededShuffle(input, 7)) // same seed ⇒ same order
    expect(input).toEqual(unpinnedIds) // input untouched
    // It is a permutation — same multiset of elements.
    expect([...seededShuffle(input, 7)].sort()).toEqual([...unpinnedIds].sort())
  })

  test('same seed ⇒ identical grid order (no hydration mismatch within a window)', () => {
    const seed = windowSeed(1_700_000_000_000)
    const a = curateGrid(pool, NOW, BIG, undefined, seed).map(l => l.id)
    const b = curateGrid(pool, NOW, BIG, undefined, seed).map(l => l.id)
    expect(a).toEqual(b)
  })

  test('the seeded grid is a permutation of the unseeded grid (same set, nothing lost)', () => {
    const seeded = curateGrid(pool, NOW, BIG, undefined, 42).map(l => l.id).sort()
    const plain = curateGrid(pool, NOW, BIG).map(l => l.id).sort()
    expect(seeded).toEqual(plain)
  })

  test('pinned items lead across every window; their order holds within the day', () => {
    const day = curateGrid(pool, NOW, BIG, undefined, 0).slice(0, 2).map(l => l.id)
    for (let bucket = 0; bucket < 12; bucket++) {
      const ids = curateGrid(pool, NOW, BIG, undefined, bucket).map(l => l.id)
      expect(ids.slice(0, 2)).toEqual(day) // pins lead, same order all day
      expect(ids.slice(0, 2).sort()).toEqual(['pin-a', 'pin-b'])
      expect(ids.slice(2).sort()).toEqual([...unpinnedIds].sort()) // only the tail is the unpinned set
    }
  })

  test('different windows produce different unpinned orders (rotation)', () => {
    const tail = (seed: number) =>
      curateGrid(pool, NOW, BIG, undefined, seed).slice(2).map(l => l.id).join(',')
    const orders = new Set<string>()
    for (let bucket = 0; bucket < 12; bucket++) orders.add(tail(bucket))
    expect(orders.size).toBeGreaterThan(1) // at least two distinct rotations across windows
  })
})

test.describe('home-curation · pool union (S2.2)', () => {
  // S2.2 unions the freshest-24 fetch with the explicit ?featured=true pin fetch in
  // getCuratedPool, so a pin older than the freshest window still reaches the page.
  test('unionById dedupes by id (first occurrence wins) and is non-mutating', () => {
    const a = [fresh, pinnedStale]
    const b = [pinnedStale, makeListing({ id: 'extra' })]
    const merged = unionById(a, b)
    expect(merged.map(l => l.id)).toEqual(['fresh', 'pinned', 'extra']) // no dup of 'pinned'
    expect(a.map(l => l.id)).toEqual(['fresh', 'pinned']) // inputs untouched
    expect(b.map(l => l.id)).toEqual(['pinned', 'extra'])
  })

  test('empty featured fetch leaves the freshest pool unchanged (graceful degrade)', () => {
    expect(unionById([fresh], []).map(l => l.id)).toEqual(['fresh'])
    expect(unionById([], [pinnedStale]).map(l => l.id)).toEqual(['pinned']) // fresh fetch failed
  })

  test('a pin OUTSIDE the freshest window, unioned in, becomes the Destacado + leads the grid', () => {
    // The freshest-24 fetch (only `fresh`) misses the old pin; the ?featured=true
    // fetch supplies it. After the union it must win Destacado and lead the grid.
    const freshOnly = [fresh] // what /store/listings?sort=reciente&limit=24 returns
    const pins = [pinnedStale] // what /store/listings?featured=true returns (older than 14d)
    expect(pickFeatured(freshOnly, NOW)?.id).toBe('fresh') // pre-union: old pin invisible
    const pool = unionById(freshOnly, pins)
    expect(pickFeatured(pool, NOW)?.id).toBe('pinned') // post-union: the pin is the Destacado
    const featured = pickFeatured(pool, NOW)
    expect(curateGrid(pool, NOW, GRID_SIZE, featured?.id).map(l => l.id)).toContain('fresh')
  })
})

// us-board S1.2 — the front page moves by itself: a daily featured pick, one item per shop.
test.describe('the board rotates without an admin', () => {
  const pool = Array.from({ length: 12 }, (_, i) => makeListing({ id: `r${i}`, created_at: new Date(NOW - (i + 1) * DAY).toISOString() }))

  test('with no pin, the featured pick changes across days and holds within one', () => {
    const picks = new Set(Array.from({ length: 7 }, (_, d) => pickFeatured(pool, NOW, daySeed(NOW + d * DAY))?.id))
    expect(picks.size).toBeGreaterThan(1)
    expect(pickFeatured(pool, NOW, daySeed(NOW))?.id).toBe(pickFeatured(pool, NOW + HOUR, daySeed(NOW + HOUR))?.id)
  })

  test('a pin still wins the featured pick over unpinned listings', () => {
    const pin = makeListing({ id: 'pin', metadata: { featured: true }, created_at: new Date(NOW - 40 * DAY).toISOString() })
    for (let d = 0; d < 5; d++) expect(pickFeatured([...pool, pin], NOW, daySeed(NOW + d * DAY))?.id).toBe('pin')
  })

  test('a listing a month old still qualifies (the old 14-day cutoff emptied the board)', () => {
    expect(isQualifying(makeListing({ id: 'month', created_at: new Date(NOW - 30 * DAY).toISOString() }), NOW)).toBe(true)
  })

  test('one item per shop in the auto-filled grid, never the featured shop again', () => {
    const big = Array.from({ length: 8 }, (_, i) => makeListing({ id: `b${i}`, shop_id: 'import' }))
    const others = Array.from({ length: 4 }, (_, i) => makeListing({ id: `o${i}`, shop_id: `maker${i}` }))
    const grid = curateGrid([...big, ...others], NOW, 6, undefined, 7, 'maker0')
    const shops = grid.map(l => l.shop_id)
    expect(new Set(shops).size).toBe(shops.length)
    expect(shops).not.toContain('maker0')
    expect(onePerShop(big).length).toBe(1)
  })
})

test.describe('category counts come from one walk over the catalog, not a request per category', () => {
  const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `l${from + i}`, category: (from + i) % 2 ? 'arte' : 'moda' }))

  test('two requests for 125 listings, every listing counted once', async () => {
    const asked: number[] = []
    const counts = await countByCategory(async (page) => { asked.push(page); return page === 1 ? rows(COUNT_PAGE_SIZE) : rows(25, 100) })
    expect(asked).toEqual([1, 2])
    expect(counts).toEqual({ moda: 63, arte: 62 })
  })

  test('a listing that repeats across pages counts once; one with no category is skipped; a runaway source stops', async () => {
    expect(await countByCategory(async (page) => page === 1 ? rows(COUNT_PAGE_SIZE) : [{ id: 'l0', category: 'moda' }, { id: 'x', category: null }])).toEqual({ moda: 50, arte: 50 })
    // A hidden listing is not counted, and does not end the walk by making a full page look short.
    const pages: number[] = []
    expect(await countByCategory(async (p) => { pages.push(p); return p === 1 ? rows(COUNT_PAGE_SIZE) : rows(2, 100) }, (l) => l.id !== 'l0')).toEqual({ moda: 50, arte: 51 })
    expect(pages).toEqual([1, 2])
    let n = 0
    await countByCategory(async () => { n++; return rows(COUNT_PAGE_SIZE) })
    expect(n).toBe(COUNT_MAX_PAGES)
  })
})

// 2026-12-11 (Daniel): pins rotate too. 15 pins set in August filled all 12 slots and never moved.
test.describe('pins rotate daily', () => {
  const pins = Array.from({ length: 15 }, (_, i) =>
    makeListing({ id: `p${i}`, metadata: { featured: true, featured_rank: i + 1 }, created_at: new Date(NOW - (i + 1) * DAY).toISOString() }))
  const filler = Array.from({ length: 6 }, (_, i) => makeListing({ id: `u${i}` }))
  const pool = [...pins, ...filler]
  const board = (now: number) => {
    const featured = pickFeatured(pool, now, daySeed(now))
    const grid = curateGrid(pool, now, curatedGridSize(pool, now, featured?.id), featured?.id, windowSeed(now), featured?.shop_id)
    return { featured: featured!.id, ids: [featured!.id, ...grid.map(l => l.id)] }
  }

  test('the Destacado is always a pin, and it changes across days', () => {
    const picks = Array.from({ length: 7 }, (_, d) => board(NOW + d * DAY).featured)
    expect(picks.every(id => id.startsWith('p'))).toBe(true)
    expect(new Set(picks).size).toBeGreaterThan(1)
  })

  test('with more pins than slots, a different set of pins shows across days', () => {
    const sets = new Set(Array.from({ length: 7 }, (_, d) => [...board(NOW + d * DAY).ids].sort().join(',')))
    expect(sets.size).toBeGreaterThan(1)
  })

  test('within one day the Destacado and the pin order hold, even across ISR windows', () => {
    const start = daySeed(NOW) * DAY
    const a = board(start + HOUR)
    const b = board(start + 5 * HOUR)
    expect(b.featured).toBe(a.featured)
    expect(b.ids.slice(0, 12)).toEqual(a.ids.slice(0, 12))
  })

  test('the order depends on the day, not on the order the catalog returned', () => {
    const seed = daySeed(NOW)
    expect(pickFeatured([...pool].reverse(), NOW, seed)?.id).toBe(pickFeatured(pool, NOW, seed)?.id)
    expect(curateGrid([...pool].reverse(), NOW, 11, undefined, 3).map(l => l.id))
      .toEqual(curateGrid(pool, NOW, 11, undefined, 3).map(l => l.id))
  })
})
