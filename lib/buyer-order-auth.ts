import 'server-only'
import { auth } from '@clerk/nextjs/server'
import { cookies } from 'next/headers'
import { ORDER_KEY_HEADER, isOrderId, orderKeyCookie } from '@/lib/order-link'

/**
 * Who is asking about this order: a signed-in buyer, or whoever opened its private link on this device. Null when
 * neither. This only gathers what the caller holds; the backend decides whether it owns the order.
 */
export async function buyerOrderAuth(orderId: string): Promise<{ userId: string | null; viaLink: boolean; headers: Record<string, string> } | null> {
  if (!isOrderId(orderId)) return null
  const key = (await cookies()).get(orderKeyCookie(orderId))?.value
  const { userId, getToken } = await auth()
  const jwt = userId ? await getToken() : null
  if (!jwt && !key) return null
  return {
    userId: userId ?? null,
    viaLink: !!key,
    headers: { ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}), ...(key ? { [ORDER_KEY_HEADER]: key } : {}) },
  }
}
