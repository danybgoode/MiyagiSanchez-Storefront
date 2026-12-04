import { expect, test } from '@playwright/test'
import { BOARD_HOME_COPY, FRONT_SIZE, SHELF_SIZE, buildBoard, canPin, takeTurns } from '../lib/us-board-home'
import type { Listing } from '../lib/types'

// us-board S4.1 — the US home fills itself: one item per maker on the cork, then shelves, and nothing live is left out.
const NOW = Date.parse('2026-12-14T15:00:00Z')
const DAY = 86_400_000
const ago = (days: number) => new Date(NOW - days * DAY).toISOString()

function item(id: string, shop: string, over: Partial<Listing> = {}, shopAge = 100): Listing {
  return {
    id, shop_id: shop, title: id, status: 'published', price_cents: 4000, currency: 'USD', category: null, collections: [], metadata: {}, tags: [],
    images: [{ url: 'https://x/a.jpg' }], created_at: ago(200), shop: { id: shop, name: `Shop ${shop}`, created_at: ago(shopAge) }, ...over,
  } as unknown as Listing
}
const ids = (ls: Listing[]) => ls.map((l) => l.id)
const everything = (b: ReturnType<typeof buildBoard>) => [...ids(b.front), ...b.shelves.flatMap((s) => ids(s.listings))]

test('only a live, in-stock item with a photo, a price and a maker to name goes up; its age does not matter', () => {
  expect(canPin(item('a', 's'))).toBe(true)
  expect(canPin(item('a', 's', { images: [] }))).toBe(false)
  expect(canPin(item('a', 's', { price_cents: null }))).toBe(false)
  expect(canPin(item('a', 's', { in_stock: false }))).toBe(false)
  expect(canPin(item('a', 's', { status: 'draft' }))).toBe(false)
  expect(canPin(item('a', 's', { shop: undefined }))).toBe(false)
})

test('the cork shows one item per shop, new shops first, and changes by the day', () => {
  const pool = ['a', 'b', 'c'].flatMap((s) => Array.from({ length: 8 }, (_, i) => item(`${s}${i}`, s, {}, s === 'c' ? 3 : 100)))
  const today = buildBoard(pool, NOW)
  expect(today.front.map((l) => l.shop_id).sort()).toEqual(['a', 'b', 'c'])
  expect(today.front[0].shop_id).toBe('c')
  expect(ids(buildBoard(pool, NOW + 60_000).front)).toEqual(ids(today.front))
  const week = new Set(Array.from({ length: 7 }, (_, d) => ids(buildBoard(pool, NOW + d * DAY).front).sort().join()))
  expect(week.size).toBeGreaterThan(1)
  expect(buildBoard(Array.from({ length: 40 }, (_, i) => item(`i${i}`, `s${i}`)), NOW).front).toHaveLength(FRONT_SIZE)
})

test('an admin pin changes nothing', () => {
  const pool = Array.from({ length: 10 }, (_, i) => item(`i${i}`, 'a'))
  const pinned = pool.map((l, i) => (i === 7 ? { ...l, metadata: { featured: true, featured_rank: 1 } } : l))
  expect(everything(buildBoard(pinned, NOW))).toEqual(everything(buildBoard(pool, NOW)))
})

test('shelves fill themselves, never repeat an item, and a small board shows everything it has', () => {
  const pool = [
    item('front', 'solo'),
    item('n1', 'a', { created_at: ago(1) }), item('n2', 'a', { created_at: ago(2) }), item('n3', 'a', { created_at: ago(2) }),
    item('c1', 'b', { price_cents: 900 }), item('c2', 'b', { price_cents: 2499 }), item('c3', 'b', { price_cents: 1200 }),
    item('h1', 'c', { category: 'hogar' }), item('h2', 'c', { category: 'hogar' }), item('h3', 'c', { category: 'hogar' }),
    item('x1', 'd'), item('x2', 'd'),
  ]
  const board = buildBoard(pool, NOW)
  expect(board.shelves.map((s) => s.key)).toEqual(['new', 'under', 'category:hogar', 'rest'])
  expect(everything(board).sort()).toEqual(ids(pool).sort())
  expect(buildBoard([], NOW)).toEqual({ front: [], shelves: [] })
  const one = buildBoard([item('only', 'a')], NOW)
  expect([ids(one.front), one.shelves]).toEqual([['only'], []])
})

test('exactly $25 is not under $25, and a big shop takes turns', () => {
  const at25 = Array.from({ length: 4 }, (_, i) => item(`i${i}`, 'a', { price_cents: 2500 }))
  expect(buildBoard(at25, NOW).shelves.map((s) => s.key)).toEqual(['rest'])
  expect(ids(takeTurns([item('a1', 'a'), item('a2', 'a'), item('a3', 'a'), item('b1', 'b')]))).toEqual(['a1', 'b1', 'a2', 'a3'])
  expect(buildBoard(Array.from({ length: 60 }, (_, i) => item(`i${i}`, 'a')), NOW).shelves[0].listings).toHaveLength(SHELF_SIZE)
})

test('both languages have every word', () => {
  expect(Object.keys(BOARD_HOME_COPY.es)).toEqual(Object.keys(BOARD_HOME_COPY.en))
  expect(Object.keys(BOARD_HOME_COPY.es.shelves)).toEqual(Object.keys(BOARD_HOME_COPY.en.shelves))
})
