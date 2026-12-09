/**
 * lib/tally-events.ts
 *
 * The funnel steps tally counts (tally.goldenfrijoles.com, the owner's first-party analytics). tally's Campaigns
 * ledger judges each paid and organic campaign on one of these, against the campaign that brought the visit
 * (the session's utm tags ride on the event). An ALLOW-list, like the Meta Pixel's: name plus the ad card id, the
 * listing mode and the shop's public slug, never anything a merchant or a buyer typed. A no-op wherever tally is not loaded (white-label shops, previews).
 */
// Every prompt-to-shop step (lib/prompt-to-shop/funnel.ts), not a selection: on 2 Dec 2026 a merchant from the
// «Se vende» ad opened a shop and connected payments, Meta counted both and tally saw neither step, so the campaign read
// 0 shops. tally now judges Miyagi's campaigns on p2s_kept | puesto_first_listing ("Shops opened").
const TALLY_EVENTS = new Set([
  'p2s_describe_submitted', // described their business in the builder box
  'p2s_preview_rendered', // the builder showed them a shop
  'p2s_version_requested', // they asked for another version
  'p2s_kept', // kept the shop: a shop opened (Meta's CompleteRegistration)
  'p2s_real_product_added', // their first real product, replacing the examples
  'p2s_payments_connected', // payments connected
  'p2s_published', // the shop is live
  'puesto_photo_read', // a photo became a listing draft on /puesto
  'puesto_first_listing', // the Puesto opened with its first live listing: what «Se vende» is paid on
  'puesto_listing_published', // every listing after that
  'catalog_order_whatsapp', // a buyer tapped «Pedir por WhatsApp» on a shop's catalog: the only trace of a WhatsApp deal
  'catalog_order_buy', // a buyer tapped «Comprar» there
  // A seller claimed a shop we set up for them (/claim finished). The outbound campaign's outcome (8 Dec 2026): before
  // this, a claim left no trace in tally, so a «sí» that became a shop was invisible to the campaign it came from.
  'shop_claimed',
])

export type Tally = (name: string, props?: Record<string, unknown>) => void

export function forwardToTally(name: string, params: Record<string, unknown>, tally: Tally | null | undefined): boolean {
  if (!TALLY_EVENTS.has(name) || typeof tally !== 'function') return false
  const props: Record<string, string> = {}
  for (const k of ['card', 'mode'] as const) if (typeof params[k] === 'string') props[k] = (params[k] as string).slice(0, 40)
  // Which shop the buyer asked: the public slug, whole (a cut slug would name another shop).
  if (typeof params.shop_slug === 'string' && params.shop_slug.length <= 120) props.shop = params.shop_slug
  try {
    tally(name, props)
  } catch {
    return false // analytics failing must never break the funnel that called it
  }
  return true
}
