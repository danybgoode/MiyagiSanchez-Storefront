import { redirect, notFound } from 'next/navigation'
import { auth } from '@clerk/nextjs/server'
import { readBuyerOrder } from '@/lib/buyer-order-read'
import { isOrderId } from '@/lib/order-link'
import OrderTrackingClient from './OrderTrackingClient'

export const metadata = { title: { absolute: 'Detalle de compra — Miyagi Sánchez' } }

export default async function BuyerOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!isOrderId(id)) notFound()
  const { getToken } = await auth()
  const clerkJwt = await getToken()
  if (!clerkJwt) redirect('/sign-in')

  const found = await readBuyerOrder(id, { Authorization: `Bearer ${clerkJwt}` })
  if (!found) notFound()
  return <OrderTrackingClient order={found.order} downloadProductId={found.downloadProductId} />
}
