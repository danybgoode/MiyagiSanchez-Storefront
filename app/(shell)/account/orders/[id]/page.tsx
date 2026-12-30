import { redirect, notFound } from 'next/navigation'
import { auth } from '@clerk/nextjs/server'
import { getSellableListing } from '@/lib/sellable-listing'
import { paidOrderFor } from '@/lib/digital-download-access'
import { readDigitalFile } from '@/lib/digital-file'
import OrderTrackingClient from './OrderTrackingClient'

export const metadata = { title: { absolute: 'Detalle de compra — Miyagi Sánchez' } }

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

export default async function BuyerOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  // Read straight from Medusa, which also enforces that the order belongs to this buyer.
  if (!id.startsWith('order_')) notFound()
  const { getToken } = await auth()
  const clerkJwt = await getToken()
  if (!clerkJwt) redirect('/sign-in')

  const res = await fetch(`${MEDUSA_BASE}/store/buyer/me/orders/${id}`, {
    headers: {
      'x-publishable-api-key': MEDUSA_PUB_KEY,
      Authorization: `Bearer ${clerkJwt}`,
    },
    cache: 'no-store',
  })
  if (!res.ok) notFound()
  const { order } = await res.json() as { order?: Parameters<typeof OrderTrackingClient>[0]['order'] }
  if (!order) notFound()
  return <OrderTrackingClient order={order} downloadProductId={await downloadableProduct(order)} />
}
