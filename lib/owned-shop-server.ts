import 'server-only'
import { db } from '@/lib/supabase'
import { NEGOCIO_TRIAL_KEY, buildNegocioTrial, canStartTrial, guardFor, type PlanState } from '@/lib/plan'
import { ownShop } from '@/lib/active-shop'
import { resolvePlan } from '@/lib/plan-server'

/**
 * The signed-in owner's current shop, its trial and its plan. Apart from lib/plan-server.ts because this half reads the
 * request (which shop this device works in), and the cached public shop pages import that one.
 */

export type OwnedShopRow = { id: string; slug: string; clerk_user_id: string | null; metadata: unknown }

/** The owner's shop row (their oldest, matching every other owner surface's lookup), or null. */
export async function readOwnedShop(clerkUserId: string): Promise<OwnedShopRow | null> {
  const { data, error } = await db
    .from('marketplace_shops')
    .select('id, slug, clerk_user_id, metadata')
    .match(await ownShop(clerkUserId))
    .maybeSingle()
  if (error) throw new Error(`marketplace_shops read failed: ${error.message}`)
  return (data as OwnedShopRow | null) ?? null
}

export type EnsureTrialResult = 'stamped' | 'already' | 'not_eligible' | 'no_shop'

/**
 * Stamp the trial once, for an owned shop that never had a trial or Negocio. Idempotent and race-safe (the guard is
 * in the UPDATE). Never call it from a public read: the trial starts when the OWNER arrives (D4), so a promoter's
 * unclaimed shop never spends its trial before the merchant claims it.
 */
export async function ensureNegocioTrial(clerkUserId: string, now: Date = new Date()): Promise<EnsureTrialResult> {
  const shop = await readOwnedShop(clerkUserId)
  if (!shop) return 'no_shop'
  if (!canStartTrial(shop.metadata)) return 'not_eligible'
  // `canStartTrial` treats a JSON-null trial as "never trialed", so the guard must match it (`json_null`), or the
  // write silently never lands and the shop never gets its trial.
  const guard = guardFor(shop.metadata, NEGOCIO_TRIAL_KEY)
  if (guard.mode === 'equals') return 'not_eligible'
  const { data, error } = await db.rpc('merge_shop_metadata', {
    p_shop_id: shop.id,
    p_patch: { [NEGOCIO_TRIAL_KEY]: buildNegocioTrial(now) },
    p_guard_key: NEGOCIO_TRIAL_KEY,
    p_guard_mode: guard.mode,
    p_expected: null,
  })
  if (error) throw new Error(`negocio trial stamp failed: ${error.message}`)
  // Zero rows: the guard fired — a trial appeared between the read and the write. That is the idempotent outcome.
  return Array.isArray(data) && data.length > 0 ? 'stamped' : 'already'
}

/** The signed-in owner's shop and its plan, for owner surfaces («Tu suscripción», the panel). */
export async function resolveMyPlan(clerkUserId: string, now: Date = new Date()): Promise<{ shop: OwnedShopRow; plan: PlanState } | null> {
  const shop = await readOwnedShop(clerkUserId)
  if (!shop) return null
  const plan = await resolvePlan(shop.metadata, { sellerClerkId: clerkUserId, shopId: shop.id, now })
  return { shop, plan }
}
