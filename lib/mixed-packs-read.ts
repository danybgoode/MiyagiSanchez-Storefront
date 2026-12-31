import 'server-only'
import { unstable_cache } from 'next/cache'
import { readShopPacks, type ShopPacks } from './mixed-packs'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const PUB_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

/** Stock and prices as they are this second: for checkout and agents. Null when they could not be read. */
export async function getShopPacksNow(slug: string): Promise<ShopPacks | null> {
  try {
    const res = await fetch(`${MEDUSA_BASE}/store/sellers/${encodeURIComponent(slug)}/mixed-packs`, {
      headers: { 'x-publishable-api-key': PUB_KEY },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    return res.ok ? readShopPacks(await res.json()) : null
  } catch {
    return null
  }
}

const cached = unstable_cache(async (slug: string) => {
  const packs = await getShopPacksNow(slug)
  // A failed read is thrown so it is never the saved answer.
  if (!packs) throw new Error('mixed packs unavailable')
  return packs
}, ['shop-mixed-packs'], { revalidate: 60, tags: ['listings'] })

/** For pages: a minute old at most. A shop whose packs can not be read simply shows none. */
export const getShopPacks = (slug: string): Promise<ShopPacks | null> => cached(slug).catch(() => null)
