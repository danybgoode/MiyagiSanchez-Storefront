/**
 * Tags that ad networks, newsletters and our own QR codes add to a link. No shop or listing page reads them on the
 * server (the visitor's browser does), so the same saved page answers with or without them. Anything else in the query
 * stays dynamic. Before 2026-12-30 every visit from an ad missed the saved page.
 */
const CAMPAIGN_TAG = /^(?:utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|gad_source|gad_campaignid|ttclid|msclkid|igsh|igshid|mc_cid|mc_eid)$/
export function onlyCampaignTags(search: string): boolean {
  return [...new URLSearchParams(search).keys()].every((key) => CAMPAIGN_TAG.test(key))
}

export type PublicReadCandidate =
  | { kind: 'shop'; shopSlug: string; tail?: string }
  | { kind: 'listing'; listingId: string }
  | { kind: 'preview'; shopSlug: string }

/** Exported so the renderer-parity spec iterates THIS set — a tail cached here with no dispatch case is a 404. */
export const MARKETPLACE_SHOP_TAILS: ReadonlySet<string> = new Set([
  'acerca',
  'catalogo',
  'colecciones',
  'disena',
  'faq',
  'paquetes',
  'politicas',
  'tienda',
])

/** The same for a shop's own address: the sections that render from the shop alone (`resolveShopPresentation`). */
export const OWN_ADDRESS_TAILS: ReadonlySet<string> = new Set(['catalogo', 'colecciones', 'disena', 'paquetes', 'tienda'])

/** D9/D10/D19: exact public shapes only; every unrecognised query/path stays dynamic. */
export function marketplacePublicReadCandidate(
  pathname: string,
  search: string,
): PublicReadCandidate | null {
  const shop = /^\/mx\/s\/([^/]+)(?:\/([^/]+))?\/?$/.exec(pathname)
  if (shop) {
    const [, shopSlug, tail] = shop
    if (search === '?preview=1' && !tail) return { kind: 'preview', shopSlug }
    if (!onlyCampaignTags(search)) return null
    if (tail && !MARKETPLACE_SHOP_TAILS.has(tail)) return null
    return { kind: 'shop', shopSlug, ...(tail ? { tail } : {}) }
  }
  if (!onlyCampaignTags(search)) return null
  const listing = /^\/mx\/l\/([^/]+)\/?$/.exec(pathname)
  return listing ? { kind: 'listing', listingId: listing[1] } : null
}

export function subdomainPublicReadCandidate(
  pathname: string,
  search: string,
): { kind: 'shop'; tail?: string } | { kind: 'listing'; listingId: string } | null {
  if (!onlyCampaignTags(search)) return null
  if (pathname === '/') return { kind: 'shop' }
  const tail = /^\/([^/]+)\/?$/.exec(pathname)?.[1]
  if (tail && OWN_ADDRESS_TAILS.has(tail)) return { kind: 'shop', tail }
  const listing = /^\/l\/([^/]+)\/?$/.exec(pathname)
  return listing ? { kind: 'listing', listingId: listing[1] } : null
}

export function embedPublicReadCandidate(
  pathname: string,
  search: string,
): { kind: 'shop'; shopSlug: string } | null {
  if (!onlyCampaignTags(search)) return null
  const shop = /^\/embed\/s\/([^/]+)\/?$/.exec(pathname)
  return shop ? { kind: 'shop', shopSlug: shop[1] } : null
}
