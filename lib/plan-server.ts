/**
 * lib/plan-server.ts — the I/O shell around `lib/plan.ts` (epic 08 · plans-gratis-negocio S1.2, README D1/D4).
 *
 * `resolvePlan` is the ONE way a gate learns a shop's plan: it reads the Medusa Commerce subscription only when the
 * shop's own grants do not already answer, then hands every fact to the pure `derivePlanFromMetadata`.
 *
 * `ensureNegocioTrial` stamps the Negocio trial (`NEGOCIO_TRIAL_DAYS`) the first time an owned shop's owner opens their panel. The write is
 * `merge_shop_metadata` guarded on the key being ABSENT: one atomic statement that merges only the trial key (a
 * concurrent change to any other key survives) and does nothing if a trial already exists — so two tabs opening the
 * panel at once can never stamp two trials, and the trial is never moved.
 *
 * server-only (reads the service-role Supabase client and the Medusa internal secret).
 */
import 'server-only'
import { getNegocioSubscription } from '@/lib/negocio-subscription'
import { getTiendaSubscription } from '@/lib/tienda-subscription'
import { derivePlanFromMetadata, isLiveDatedGrant, readNegocioGrant, tiendaLookupNeeded, type PlanState } from '@/lib/plan'

export type ResolvePlanOptions = {
  /** The shop owner's Clerk id — the key of their Medusa Commerce subscription. Omit for an unowned shop. */
  sellerClerkId?: string | null
  /** The marketplace shop id: a plan is per shop, so the subscription must be this shop's (README D1). */
  shopId?: string | null
  /** Pass a known Negocio answer (a caller that already read it, or a test) to skip the lookup. */
  hasActiveSubscription?: boolean
  /** Pass a known Tienda answer to skip its lookup. Omitted: looked up when needed (`tiendaSubscriptionFacts`). */
  hasActiveTiendaSubscription?: boolean
  now?: Date
}

/**
 * The monthly Plan Tienda subscription answer (plan-tienda S2.2, replacing sprint 1's "nobody can hold one yet").
 * Read from Medusa Commerce through `lib/tienda-subscription.ts`, and ONLY when nothing that outranks it already
 * decides the plan (`tiendaLookupNeeded`) — most shops pay no extra round trip. A failed read is
 * `{ hasActiveTiendaSubscription: undefined, tiendaSubscriptionUnavailable: true }`, never "not subscribed": the plan
 * then reads `unavailable` unless something that WAS read is live (lib/plan.ts header).
 */
async function tiendaSubscriptionFacts(
  metadata: unknown,
  hasActiveSubscription: boolean | undefined,
  opts: ResolvePlanOptions,
  now: Date,
): Promise<{ hasActiveTiendaSubscription: boolean | undefined; tiendaSubscriptionUnavailable?: boolean }> {
  if (opts.hasActiveTiendaSubscription !== undefined) return { hasActiveTiendaSubscription: opts.hasActiveTiendaSubscription }
  if (!tiendaLookupNeeded(metadata, hasActiveSubscription, now)) return { hasActiveTiendaSubscription: undefined }
  // Without BOTH ids there is no subscription to look up — an unowned shop cannot hold one, exactly as the Negocio
  // lookup below treats it. That is a known absence, not "could not look".
  if (!opts.sellerClerkId || !opts.shopId) return { hasActiveTiendaSubscription: false }
  const sub = await getTiendaSubscription(opts.sellerClerkId, opts.shopId)
  return sub.unavailable
    ? { hasActiveTiendaSubscription: undefined, tiendaSubscriptionUnavailable: true }
    : { hasActiveTiendaSubscription: sub.active }
}

/**
 * The shop's plan. The Negocio subscription is looked up only when nothing on the shop already makes it Negocio (a
 * comp or a live dated grant), and the Tienda subscription only when neither Negocio nor a live trial (nor a live
 * Tienda grant) decides it, so most reads cost no backend round-trip. A failed lookup yields `reason: 'unavailable'`
 * (Gratis for gating, never a grant and never `unpaid`) unless something that was read is live — see the header of
 * `lib/plan.ts`.
 */
export async function resolvePlan(metadata: unknown, opts: ResolvePlanOptions = {}): Promise<PlanState> {
  const now = opts.now ?? new Date()
  const grant = readNegocioGrant(metadata)
  const grantDecides = grant?.type === 'comp' || isLiveDatedGrant(grant, now)

  // No lookup without BOTH ids: the Backend requires shop_id (a plan is per shop), so an unowned shop or a caller
  // without the shop id never reaches it.
  if (grantDecides || opts.hasActiveSubscription !== undefined || !opts.sellerClerkId || !opts.shopId) {
    const hasActiveSubscription = opts.hasActiveSubscription ?? false
    const tienda = await tiendaSubscriptionFacts(metadata, hasActiveSubscription, opts, now)
    return derivePlanFromMetadata(metadata, { hasActiveSubscription, ...tienda }, now)
  }
  const sub = await getNegocioSubscription(opts.sellerClerkId, opts.shopId)
  const hasActiveSubscription = sub.unavailable ? undefined : sub.active
  const tienda = await tiendaSubscriptionFacts(metadata, hasActiveSubscription, opts, now)
  return derivePlanFromMetadata(metadata, { hasActiveSubscription, subscriptionUnavailable: sub.unavailable, ...tienda }, now)
}

/**
 * The plan for a shop given its metadata, its owner and its id, for the item composers (custom domain, ML sync).
 * The shop id is REQUIRED: Negocio is per shop, and guessing it (say, the owner's oldest shop) would let one shop's
 * subscription open items on another (Codex, #471). Any failure returns null: the plan then opens nothing.
 */
export async function resolvePlanForOwner(
  metadata: unknown,
  opts: { sellerClerkId: string; shopId: string; now?: Date },
): Promise<PlanState | null> {
  try {
    return await resolvePlan(metadata, { sellerClerkId: opts.sellerClerkId, shopId: opts.shopId, now: opts.now })
  } catch (e) {
    console.error('[plan] owner plan read failed:', e)
    return null
  }
}
