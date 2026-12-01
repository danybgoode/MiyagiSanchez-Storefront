/**
 * lib/puesto-server.ts — the I/O behind the free Puesto (epic puesto-tier). Since v2 the Puesto opens through the shop
 * builder's keep (`claim-server.ts` → `stampPuestoMarker`); this file holds the marker write and the 15-listing gate. Every decision is in `lib/puesto.ts` and
 * `lib/plan.ts`; this file only reads and writes.
 *
 * Called IN-PROCESS with the caller's own Clerk token. Never `fetch()` our own `/api/sell/*` routes from here: a
 * server-side request carries no session cookie (team memory, PR 244).
 */

import 'server-only'
import { db } from '@/lib/supabase'
import { readOwnedShop, resolvePlan } from '@/lib/plan-server'
import { PLAN_PUESTO_KEY, buildPlanPuesto, guardFor, hasPuestoMarker } from '@/lib/plan'
import { decidePuestoCap, liveFromStatusCounts, PUESTO_FULL_MESSAGE, type CapDecision } from '@/lib/puesto'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const PUB_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

/** Write `plan_puesto` once, on the owner's shop row. True when the shop carries it afterwards. */
export async function stampPuestoMarker(userId: string): Promise<boolean> {
  const shop = await readOwnedShop(userId)
  if (!shop) return false
  if (hasPuestoMarker(shop.metadata)) return true
  const guard = guardFor(shop.metadata, PLAN_PUESTO_KEY)
  if (guard.mode === 'equals') return true
  const { data, error } = await db.rpc('merge_shop_metadata', {
    p_shop_id: shop.id,
    p_patch: { [PLAN_PUESTO_KEY]: buildPlanPuesto() },
    p_guard_key: PLAN_PUESTO_KEY,
    p_guard_mode: guard.mode,
    p_expected: null,
  })
  if (error) throw new Error(error.message)
  // Zero rows: the guard fired — a marker landed between the read and the write. Either way the shop carries one.
  return Array.isArray(data)
}

/** Live listings for the signed-in seller, or null when the catalog could not be read. */
export async function countLiveListings(clerkJwt: string): Promise<number | null> {
  try {
    const res = await fetch(`${MEDUSA_BASE}/store/sellers/me/products?limit=1`, {
      headers: { 'Content-Type': 'application/json', 'x-publishable-api-key': PUB_KEY, Authorization: `Bearer ${clerkJwt}` },
      cache: 'no-store',
    })
    if (res.status === 404) return 0
    if (!res.ok) return null
    const body = (await res.json().catch(() => null)) as { status_counts?: unknown } | null
    return liveFromStatusCounts(body?.status_counts)
  } catch {
    return null
  }
}

export type PuestoGate =
  | { kind: 'not_puesto' }
  | { kind: 'ok'; live: number }
  | { kind: 'full'; live: number; message: string }
  | { kind: 'unavailable' }

/**
 * May this seller add `adding` listings? Only a shop whose PLAN is `puesto` is capped: the marker alone is not enough
 * (a Puesto that paid for Tienda keeps its marker and is no longer capped). Fast path: no marker, no lookup.
 * A count we could not read refuses (`unavailable`) rather than letting a possibly-full Puesto add more.
 */
export async function puestoGate(userId: string, clerkJwt: string, adding = 1): Promise<PuestoGate> {
  let shop: Awaited<ReturnType<typeof readOwnedShop>>
  try { shop = await readOwnedShop(userId) } catch { return { kind: 'unavailable' } }
  if (!shop || !hasPuestoMarker(shop.metadata)) return { kind: 'not_puesto' }
  // The marker is there: a plan we could not read (a throw, or a subscription lookup that failed → `unavailable`)
  // refuses rather than lets a possibly-full Puesto overfill. Only a plan READ as something else lifts the cap.
  const plan = await resolvePlan(shop.metadata, { sellerClerkId: userId, shopId: shop.id }).catch(() => null)
  if (!plan || plan.reason === 'unavailable') return { kind: 'unavailable' }
  if (plan.plan !== 'puesto') return { kind: 'not_puesto' }
  const live = await countLiveListings(clerkJwt)
  if (live === null) return { kind: 'unavailable' }
  const decision: CapDecision = decidePuestoCap(live, adding)
  return decision.allowed ? { kind: 'ok', live } : { kind: 'full', live, message: PUESTO_FULL_MESSAGE }
}
