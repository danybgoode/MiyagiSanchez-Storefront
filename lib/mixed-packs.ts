/**
 * Mixed packs: pieces of one group count together, in any product and size, toward each product's own quantity
 * price. The backend works out what is charged (`apps/backend/src/lib/mixed-packs.ts`); this mirrors it only so the
 * buyer sees the same price while choosing. Pure: no reads here (`lib/mixed-packs-read.ts` does those).
 */
import { resolveTierForQuantity, sanitizeTierLadder, type PriceGridTier, type PriceGridVariant } from './price-grid'

export interface PackProduct { id: string; title: string; image: string | null; variants: PriceGridVariant[] }
export interface PackGroup { key: string; name: string; products: PackProduct[] }
export interface ShopPacks { groups: PackGroup[]; currency: string; sellerId: string; market: string }
/** variant id → pieces */
export type Picks = Record<string, number>
export interface PackLine { product: PackProduct; variant: PriceGridVariant; quantity: number; unitCents: number }

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)

/** The backend's answer, or null when it is not one we can sell from. A damaged product is left out, never guessed. */
export function readShopPacks(raw: unknown): ShopPacks | null {
  const data = raw as { groups?: unknown; currency?: unknown; seller_id?: unknown; market_code?: unknown } | null
  const currency = text(data?.currency), sellerId = text(data?.seller_id), market = text(data?.market_code)
  if (!data || !Array.isArray(data.groups) || !currency || !sellerId || !market) return null
  const groups = (data.groups as Array<Record<string, unknown>>).flatMap((g): PackGroup[] => {
    const key = text(g?.key), name = text(g?.name)
    if (!key || !name || !Array.isArray(g.products)) return []
    const products = (g.products as Array<Record<string, unknown>>).flatMap((p): PackProduct[] => {
      const id = text(p?.id), title = text(p?.title)
      if (!id || !title || !Array.isArray(p.variants)) return []
      const variants = (p.variants as Array<Record<string, unknown>>).flatMap((v): PriceGridVariant[] => {
        const vid = text(v?.id), tiers = sanitizeTierLadder(v?.tiers)
        if (!vid || !tiers.length || !v.options || typeof v.options !== 'object') return []
        return [{ id: vid, options: v.options as Record<string, string>, manage_inventory: v.manage_inventory === true, available: typeof v.available === 'number' ? v.available : null, tiers }]
      })
      return variants.length ? [{ id, title, image: text(p.image), variants }] : []
    })
    return products.length ? [{ key, name, products }] : []
  })
  return { groups, currency, sellerId, market }
}

/** «Chica», «Chica / Negro»; empty for a product sold in one size only. */
export function sizeLabel(variant: PriceGridVariant): string {
  return Object.entries(variant.options).filter(([title]) => title !== 'Default').map(([, value]) => value).join(' / ')
}

export const roomFor = (variant: PriceGridVariant): number => variant.available ?? Infinity
export const totalPieces = (picks: Picks): number => Object.values(picks).reduce((sum, n) => sum + n, 0)

/** Only pieces of this group that exist and are in stock survive: a shared or saved link may be out of date. */
export function keepBuyable(group: PackGroup, picks: Picks): Picks {
  const kept: Picks = {}
  for (const { variants } of group.products) for (const v of variants) {
    const n = Math.min(Math.floor(picks[v.id] ?? 0), roomFor(v))
    if (n > 0) kept[v.id] = n
  }
  return kept
}

export function priceLines(group: PackGroup, picks: Picks): PackLine[] {
  const pieces = totalPieces(picks)
  return group.products.flatMap((product) => product.variants.flatMap((variant): PackLine[] => {
    const quantity = picks[variant.id] ?? 0
    const tier = quantity > 0 ? resolveTierForQuantity(variant.tiers, pieces) : null
    return tier ? [{ product, variant, quantity, unitCents: tier.amount }] : []
  }))
}

export const linesTotal = (lines: PackLine[]): number => lines.reduce((sum, l) => sum + l.unitCents * l.quantity, 0)

export interface PackStep { from: number; cents: number; exact: boolean }

/** The group's price list as a buyer reads it: from how many pieces, at what price each (the lowest when they differ). */
export function packSteps(products: Array<{ variants: Array<{ tiers: PriceGridTier[] }> }>): PackStep[] {
  const ladders = products.flatMap((p) => p.variants.map((v) => v.tiers))
  const starts = [...new Set(ladders.flatMap((tiers) => tiers.map((t) => t.min_quantity)))].sort((a, b) => a - b)
  return starts.flatMap((from): PackStep[] => {
    const prices = ladders.flatMap((tiers) => resolveTierForQuantity(tiers, from)?.amount ?? [])
    return prices.length ? [{ from, cents: Math.min(...prices), exact: new Set(prices).size === 1 }] : []
  })
}

/** How many more pieces until something already picked gets cheaper; null when this is the best price. */
export function nextStep(group: PackGroup, picks: Picks): { missing: number; cents: number; exact: boolean } | null {
  const lines = priceLines(group, picks), pieces = totalPieces(picks)
  const starts = lines.flatMap(({ variant, unitCents }) => variant.tiers.filter((t) => t.min_quantity > pieces && t.amount < unitCents).map((t) => t.min_quantity))
  if (!starts.length) return null
  const at = Math.min(...starts)
  const prices = lines.flatMap(({ variant }) => resolveTierForQuantity(variant.tiers, at)?.amount ?? [])
  return { missing: at - pieces, cents: Math.min(...prices), exact: new Set(prices).size === 1 }
}

/** The sizes a pack can be filled in, in the order the products list them. */
export function groupSizes(group: PackGroup): string[] {
  return [...new Set(group.products.flatMap((p) => p.variants.map(sizeLabel)))].filter(Boolean)
}

/** Fills up to `target` pieces in one size, one of each product at a time, so a dozen comes out as varied as it can. */
export function fillPack(group: PackGroup, picks: Picks, target: number, size: string | null): Picks {
  const filled = { ...picks }
  const options = group.products.flatMap((p) => p.variants.filter((v) => size === null || sizeLabel(v) === size).slice(0, size === null ? 1 : undefined))
  for (let pieces = totalPieces(filled); pieces < target; pieces++) {
    const room = options.filter((v) => (filled[v.id] ?? 0) < roomFor(v))
    if (!room.length) break
    const least = room.reduce((a, b) => ((filled[b.id] ?? 0) < (filled[a.id] ?? 0) ? b : a))
    filled[least.id] = (filled[least.id] ?? 0) + 1
  }
  return filled
}

// ── A pack in a link ────────────────────────────────────────────────────────
// `variant:pieces,variant:pieces`. It names what to buy and never a price, so a changed link can only change the order.
export const MAX_PACK_LINES = 100
export const MAX_PACK_PIECES = 5000

export const writePicks = (picks: Picks): string => Object.entries(picks).filter(([, n]) => n > 0).map(([id, n]) => `${id}:${n}`).join(',')

export function readPicks(raw: unknown): Picks {
  if (typeof raw !== 'string') return {}
  const picks: Picks = {}
  for (const part of raw.split(',').slice(0, MAX_PACK_LINES)) {
    const match = /^(variant_[A-Za-z0-9]+):([1-9]\d{0,3})$/.exec(part)
    if (match) picks[match[1]] = (picks[match[1]] ?? 0) + Number(match[2])
  }
  return totalPieces(picks) <= MAX_PACK_PIECES ? picks : {}
}

/** One checkout may hold several groups; each is priced on its own pieces. */
export function packOrder(packs: ShopPacks, picks: Picks): { lines: PackLine[]; dropped: boolean } {
  const kept = packs.groups.map((group) => ({ group, picks: keepBuyable(group, picks) }))
  return {
    lines: kept.flatMap((k) => priceLines(k.group, k.picks)),
    dropped: kept.reduce((sum, k) => sum + totalPieces(k.picks), 0) !== totalPieces(picks),
  }
}

export const packCheckoutPath = (shopSlug: string, picks: Picks): string =>
  `/checkout/paquete?tienda=${encodeURIComponent(shopSlug)}&piezas=${encodeURIComponent(writePicks(picks))}`
