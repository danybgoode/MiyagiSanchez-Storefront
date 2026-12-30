import { db } from '@/lib/supabase'
import { ACTIVE_SHOP_COOKIE, pickOwnedRow, type OwnedRow } from '@/lib/active-shop-core'

/**
 * Which of the owner's shops this device is working in (one login, several shops).
 *
 * The choice lives in a cookie, per device and not per account: a sale rung up on the counter's phone must not land in
 * the other brand because somebody switched shops on a laptop. It holds a Medusa seller id and grants nothing: the
 * backend and `ownShop` both pick only among shops the person owns.
 */

/** Loaded on use: modules with unit specs import this file, and the spec runner has no Next request. */
async function cookieShop(): Promise<string | undefined> {
  const { cookies } = await import('next/headers')
  return (await cookies()).get(ACTIVE_SHOP_COOKIE)?.value
}

/** Headers for a Medusa `/store/sellers/me*` call. Every one of them needs this, or it answers for the first shop. */
export async function activeShopHeader(): Promise<Record<string, string>> {
  const id = await cookieShop()
  return id ? { 'x-miyagi-shop': id } : {}
}

/**
 * The `.match()` filter for the owner's current `marketplace_shops` row:
 *
 *   db.from('marketplace_shops').select('id').match(await ownShop(userId)).maybeSingle()
 *
 * 🚨 Never filter that table by `clerk_user_id` alone to find "the" shop: with two shops it is a coin toss.
 * With several shops and no usable cookie it follows Medusa's answer, so both databases always mean the same shop.
 */
export async function ownShop(userId: string): Promise<{ clerk_user_id: string; id?: string }> {
  const { data } = await db
    .from('marketplace_shops')
    .select('id, metadata')
    .eq('clerk_user_id', userId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
  const rows = (data ?? []) as OwnedRow[]
  if (rows.length < 2) return rows[0] ? { clerk_user_id: userId, id: rows[0].id } : { clerk_user_id: userId }
  const asked = pickOwnedRow(rows, await cookieShop())
  if (asked) return { clerk_user_id: userId, id: asked.id }
  const { getMySeller } = await import('@/lib/get-my-seller')
  const row = pickOwnedRow(rows, (await getMySeller())?.id) ?? rows[0]
  return { clerk_user_id: userId, id: row.id }
}
