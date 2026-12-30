/**
 * lib/puesto-server.ts — the I/O behind the free Puesto (epic puesto-tier). Since v2 the Puesto opens through the shop
 * builder's keep (`claim-server.ts` → `stampPuestoMarker`); this file holds the marker write and the 15-listing gate. Every decision is in `lib/puesto.ts` and
 * `lib/plan.ts`; this file only reads and writes.
 *
 * Called IN-PROCESS with the caller's own Clerk token. Never `fetch()` our own `/api/sell/*` routes from here: a
 * server-side request carries no session cookie (team memory, PR 244).
 */

import 'server-only'
import { currentUser } from '@clerk/nextjs/server'
import { db } from '@/lib/supabase'
import { ensureShop } from '@/lib/ensure-shop'
import { lookupSeller } from '@/lib/prompt-to-shop/claim-server'
import { tg } from '@/lib/telegram'
import { resolvePlan } from '@/lib/plan-server'
import { readOwnedShop } from '@/lib/owned-shop-server'
import { PLAN_PUESTO_KEY, buildPlanPuesto, guardFor, hasPuestoMarker } from '@/lib/plan'
import { decidePuestoCap, liveFromStatusCounts, puestoName, PUESTO_FULL_MESSAGE, type CapDecision } from '@/lib/puesto'
import { activeShopHeader } from '@/lib/active-shop'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const PUB_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

export type OpenPuestoResult =
  | { ok: true; slug: string; sellerId: string; opened: boolean; isPuesto: boolean }
  | { ok: false; status: number; error: string }

/**
 * The signed-in visitor's Puesto: theirs if they already have a shop (a shop keeps its own plan — a Tienda publishing
 * from /puesto is still a Tienda), or a new one, opened with their first name and the Puesto marker.
 *
 * The marker is written AFTER the shop exists, guarded on the key being absent (one atomic `merge_shop_metadata`, so
 * a retry or a second tab writes nothing twice). If that write fails the shop is still real and the listing still
 * publishes; the shop is then an ordinary new shop (it would get the panel's trial), which is the old behaviour, not
 * a broken one — so we alert and carry on rather than fail the visitor's first listing.
 */
export async function openPuesto(userId: string, clerkJwt: string): Promise<OpenPuestoResult> {
  const before = await lookupSeller(clerkJwt)
  if (before.state === 'unavailable') return { ok: false, status: 503, error: 'No pudimos revisar tu cuenta. Inténtalo en un momento.' }
  if (before.state === 'present') {
    const shop = await readOwnedShop(userId).catch(() => null)
    return { ok: true, slug: before.seller.slug, sellerId: before.seller.id, opened: false, isPuesto: hasPuestoMarker(shop?.metadata) }
  }

  const user = await currentUser().catch(() => null)
  let marked = false
  const created = await ensureShop(userId, clerkJwt, { name: puestoName(user?.firstName), operatingMarket: 'mx' }, {
    // Only a shop created HERE becomes a Puesto (a 200 found an existing seller in a race: it keeps its own plan), and
    // the marker lands before the welcome email, which reads it to describe the free Puesto instead of the trial.
    afterCreate: async () => { marked = await stampPuestoMarker(userId) },
  })
  if (!created.ok) return { ok: false, status: created.status, error: created.error }
  if (created.status === 201 && !marked) {
    console.error('[puesto] marker write failed', created.sellerId)
    await Promise.resolve(tg.alert(`Puesto ${created.shopSlug}: no se pudo escribir plan_puesto; la tienda quedó como tienda nueva.`)).catch(() => {})
  }
  return { ok: true, slug: created.shopSlug, sellerId: created.sellerId, opened: created.status === 201, isPuesto: created.status === 201 && marked }
}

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
      headers: { 'Content-Type': 'application/json', 'x-publishable-api-key': PUB_KEY, Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) },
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
