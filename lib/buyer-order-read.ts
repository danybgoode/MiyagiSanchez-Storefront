import 'server-only'
import { getSellableListing } from '@/lib/sellable-listing'
import { paidOrderFor } from '@/lib/digital-download-access'
import { readDigitalFile } from '@/lib/digital-file'
import type OrderTrackingClient from '@/app/(shell)/account/orders/[id]/OrderTrackingClient'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

type TrackedOrder = Parameters<typeof OrderTrackingClient>[0]['order']

/**
 * The paid product of this order that has a file to download, if any. Asked of the product itself: Medusa's
 * normalized order says `listing_type: 'product'` for everything.
 */
async function downloadableProduct(order: TrackedOrder): Promise<string | null> {
  for (const { product_id: productId } of order.line_items ?? []) {
    if (!productId || !paidOrderFor(productId, [order])) continue
    const listing = await getSellableListing(productId).catch(() => null)
    if (listing?.listing_type === 'digital' && readDigitalFile(listing.metadata)) return productId
  }
  return null
}

/** One order as its buyer sees it, or null. Medusa enforces that it belongs to whoever these headers identify. */
export async function readBuyerOrder(id: string, headers: Record<string, string>): Promise<{ order: TrackedOrder; downloadProductId: string | null } | null> {
  const res = await fetch(`${MEDUSA_BASE}/store/buyer/me/orders/${id}`, {
    headers: { 'x-publishable-api-key': MEDUSA_PUB_KEY, ...headers },
    cache: 'no-store',
  })
  if (!res.ok) return null
  const { order } = await res.json() as { order?: TrackedOrder }
  return order ? { order, downloadProductId: await downloadableProduct(order) } : null
}
