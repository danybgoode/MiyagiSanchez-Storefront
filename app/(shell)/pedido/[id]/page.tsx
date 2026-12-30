import { notFound } from 'next/navigation'
import OrderTrackingClient from '@/app/(shell)/account/orders/[id]/OrderTrackingClient'
import { BuyerCopyText } from '@/app/components/BuyerPresentationContext'
import { buyerOrderAuth } from '@/lib/buyer-order-auth'
import { readBuyerOrder } from '@/lib/buyer-order-read'
import { isOrderId } from '@/lib/order-link'

export const metadata = { title: { absolute: 'Tu pedido' }, robots: { index: false, follow: false } }

/** An order opened with its private link (the key is already in a cookie, see [key]/route.ts). No account needed. */
export default async function PrivateOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isOrderId(id)) notFound()
  const buyer = await buyerOrderAuth(id)
  const found = buyer && await readBuyerOrder(id, buyer.headers)
  if (!found) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <h1 className="text-xl font-bold mb-2"><BuyerCopyText copyKey="pedido.openFromEmailTitle" /></h1>
        <p className="text-sm text-[var(--color-muted)]"><BuyerCopyText copyKey="pedido.openFromEmailBody" /></p>
      </div>
    )
  }
  return <OrderTrackingClient order={found.order} downloadProductId={found.downloadProductId} viaLink />
}
