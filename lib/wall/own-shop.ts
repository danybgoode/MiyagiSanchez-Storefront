import 'server-only'
import { db } from '@/lib/supabase'
import { ownShop } from '@/lib/active-shop'
import type { WallShop } from './store'

/**
 * The caller's own shop, or null. The ONLY way a write path learns a shop id.
 *
 * Apart from ./store because it reads the request, and the cached public shop page imports that one.
 */
export async function resolveOwnShop(clerkUserId: string): Promise<WallShop | null> {
  const { data } = await db
    .from('marketplace_shops')
    .select('id, slug, name')
    .match(await ownShop(clerkUserId))
    .maybeSingle()
  return data ?? null
}
