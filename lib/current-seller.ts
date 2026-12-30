import 'server-only'

import { auth, currentUser } from '@clerk/nextjs/server'
import { ensureSupabaseShopMirror, type MedusaSellerForMirror } from '@/lib/provisioning'
import { activeShopHeader } from '@/lib/active-shop'

/** The signed-in person's own shop, with its Supabase mirror. Null when signed out or without a shop. */
export async function resolveCurrentSeller(): Promise<{
  userId: string
  seller: MedusaSellerForMirror
  shop: { id: string; slug: string; metadata: Record<string, unknown> | null }
} | null> {
  const user = await currentUser()
  if (!user) return null
  const { getToken } = await auth()
  const clerkJwt = await getToken()
  if (!clerkJwt) return null

  const res = await fetch(`${process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'}/store/sellers/me`, {
    headers: {
      'Content-Type': 'application/json',
      'x-publishable-api-key': process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? '',
      Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()),
    },
    cache: 'no-store',
  })
  if (!res.ok) return null
  const { seller } = await res.json() as { seller: MedusaSellerForMirror }
  const shop = await ensureSupabaseShopMirror(seller, user.id)
  if (!shop?.id) return null
  return { userId: user.id, seller, shop }
}
