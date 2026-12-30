/** The pure half of lib/active-shop.ts. The cookie holds a Medusa seller id. */
export const ACTIVE_SHOP_COOKIE = 'ms_shop'

/** One of the signed-in person's shops, as the panel's switcher lists them. `id` is the Medusa seller id. */
export interface OwnedShop { id: string; slug: string; name: string }

export interface OwnedRow { id: string; metadata: unknown }

/** The owned row that mirrors this Medusa seller, or undefined. */
export function pickOwnedRow<T extends OwnedRow>(rows: readonly T[], sellerId: string | null | undefined): T | undefined {
  if (!sellerId) return undefined
  return rows.find((row) => (row.metadata as { medusa_seller_id?: unknown } | null)?.medusa_seller_id === sellerId)
}

/** The owner's row to update for this seller: its own, or a lone row that never recorded any seller. */
export function pickMirrorRow<T extends OwnedRow>(rows: readonly T[], sellerId: string): T | undefined {
  const own = pickOwnedRow(rows, sellerId)
  if (own) return own
  const [only, ...others] = rows
  const unlinked = !(only?.metadata as { medusa_seller_id?: unknown } | null)?.medusa_seller_id
  return only && others.length === 0 && unlinked ? only : undefined
}
