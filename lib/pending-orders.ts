import 'server-only'
import { cache } from 'react'
import { auth } from '@clerk/nextjs/server'
import { activeShopHeader } from '@/lib/active-shop'
import { countOrdersToPrepare } from '@/lib/pending-orders-count'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

/** Orders the active shop still has to prepare. Null = could not be read, which is not zero. One read per request. */
export const getPendingOrderCount = cache(async (): Promise<number | null> => {
  try {
    const { getToken } = await auth()
    const clerkJwt = await getToken()
    if (!clerkJwt) return null
    const res = await fetch(`${MEDUSA_BASE}/store/sellers/me/orders`, {
      headers: { 'x-publishable-api-key': MEDUSA_PUB_KEY, Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const { orders } = await res.json() as { orders?: Array<{ status?: string | null }> }
    return countOrdersToPrepare(orders ?? [])
  } catch (e) {
    console.error('[pending-orders] could not count:', e)
    return null
  }
})
