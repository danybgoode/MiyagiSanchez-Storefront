import { daySeed, onePerShop, seededShuffle } from './home-curation'
import type { Listing } from './types'

/**
 * The US home is a corkboard (us-board S4.1): one thing from each maker, then shelves that fill themselves from whatever
 * is live. Pure, and no admin pin is read on purpose: the board must stay right when nobody touches it, including when it
 * is nearly empty. `pool` has already been through `withoutHiddenUsShops`.
 */

export const FRONT_SIZE = 12
export const SHELF_SIZE = 8
/** A shelf of one looks broken; its item waits for the last shelf instead, so nothing live is ever left out. */
export const SHELF_MIN = 2
export const UNDER_CENTS = 2500
const DAY_MS = 86_400_000
const NEW_SHOP_DAYS = 14
const NEW_ITEM_DAYS = 7

export type Shelf = { key: 'new' | 'under' | 'rest' | `category:${string}`; listings: Listing[] }

/** On the board: live, in stock, with a photo, a price and a maker to name. Any age. */
export function canPin(l: Listing): boolean {
  return (l.status === 'active' || l.status === 'published')
    && (l.images?.length ?? 0) > 0
    && l.price_cents != null
    && l.in_stock !== false
    && !!l.shop?.name?.trim()
}

const within = (iso: string | null | undefined, days: number, now: number) => {
  const at = Date.parse(iso ?? '')
  return Number.isFinite(at) && now - at <= days * DAY_MS
}

/** Take turns between shops, so a maker with forty items does not own a shelf. Order inside each shop is kept. */
export function takeTurns(listings: Listing[]): Listing[] {
  const out: Listing[] = []
  let left = listings
  while (left.length > 0) {
    const round = onePerShop(left)
    out.push(...round)
    const taken = new Set(round.map((l) => l.id))
    left = left.filter((l) => !taken.has(l.id))
  }
  return out
}

/** Today's board: the front (one item per shop, new shops first, reshuffled daily) and the shelves under it. */
export function buildBoard(pool: Listing[], now: number): { front: Listing[]; shelves: Shelf[] } {
  const live = seededShuffle(pool.filter(canPin), daySeed(now))
  const isNewShop = (l: Listing) => within(l.shop?.created_at, NEW_SHOP_DAYS, now)
  const perShop = onePerShop(live)
  const front = [...perShop.filter(isNewShop), ...perShop.filter((l) => !isNewShop(l))].slice(0, FRONT_SIZE)

  const shown = new Set(front.map((l) => l.id))
  const shelves: Shelf[] = []
  const fill = (key: Shelf['key'], fits: (l: Listing) => boolean, min = SHELF_MIN) => {
    const listings = takeTurns(live.filter((l) => !shown.has(l.id) && fits(l))).slice(0, SHELF_SIZE)
    if (listings.length < min) return
    for (const l of listings) shown.add(l.id)
    shelves.push({ key, listings })
  }
  fill('new', (l) => within(l.created_at, NEW_ITEM_DAYS, now))
  fill('under', (l) => l.price_cents! < UNDER_CENTS)
  const categories = [...new Set(live.map((l) => l.category).filter((c): c is string => !!c))].sort()
  for (const category of categories) fill(`category:${category}`, (l) => l.category === category)
  fill('rest', () => true, 1)
  return { front, shelves }
}

/** The board's own words. Not in the dictionaries: they belong to one page, like `lib/booth.ts`. */
export const BOARD_HOME_COPY = Object.freeze({
  en: {
    title: 'Made by somebody.',
    lead: 'One thing from each maker at a time. Tap it to meet them.',
    by: 'by',
    all: 'See everything',
    spotTitle: 'YOUR THING HERE',
    spotBody: 'Make something?\nThere’s a free booth for it.',
    spotCta: 'get a booth',
    // Also what a failed catalog read shows, so it must not claim the board is empty.
    empty: 'Every spot here belongs to somebody. This one could be yours.',
    shelves: { new: 'New this week', under: 'Under $25', rest: 'More on the board' },
  },
  es: {
    title: 'Hecho por alguien.',
    lead: 'Una cosa de cada quien a la vez. Tócala para conocer a quien la hizo.',
    by: 'de',
    all: 'Ver todo',
    spotTitle: 'AQUÍ VA LO TUYO',
    spotBody: '¿Haces algo?\nHay un puesto gratis para eso.',
    spotCta: 'abre tu puesto',
    empty: 'Cada lugar de aquí es de alguien. Este puede ser tuyo.',
    shelves: { new: 'Nuevo esta semana', under: 'Menos de $25', rest: 'Más en el tablero' },
  },
})
