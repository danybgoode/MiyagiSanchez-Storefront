/**
 * lib/tally-events.ts
 *
 * The funnel steps tally counts (tally.goldenfrijoles.com, the owner's first-party analytics). tally's Campaigns
 * ledger judges each paid and organic campaign on one of these, against the campaign that brought the visit
 * (the session's utm tags ride on the event). An ALLOW-list, like the Meta Pixel's: name plus the ad card id and the
 * listing mode, never anything a merchant typed. A no-op wherever tally is not loaded (white-label shops, previews).
 */
const TALLY_EVENTS = new Set([
  'p2s_describe_submitted', // described their business in the builder box
  'p2s_kept', // kept the shop
  'p2s_published', // the shop is live
  'puesto_photo_read', // a photo became a listing draft on /puesto
  'puesto_first_listing', // the Puesto opened with its first live listing: what «Se vende» is paid on
  'puesto_listing_published', // every listing after that
])

export type Tally = (name: string, props?: Record<string, unknown>) => void

export function forwardToTally(name: string, params: Record<string, unknown>, tally: Tally | null | undefined): boolean {
  if (!TALLY_EVENTS.has(name) || typeof tally !== 'function') return false
  const props: Record<string, string> = {}
  for (const k of ['card', 'mode'] as const) if (typeof params[k] === 'string') props[k] = (params[k] as string).slice(0, 40)
  try {
    tally(name, props)
  } catch {
    return false // analytics failing must never break the funnel that called it
  }
  return true
}
