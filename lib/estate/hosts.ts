/**
 * Which addresses belong to a real estate agency, answered from memory (D2, D3).
 *
 * The middleware asks this on every request to a shop's own address. A database trip from the VM costs ~160 ms, so the
 * short list of agencies is kept for a minute and refreshed in the background; only the first request after a restart
 * waits. If the database cannot be read, the last list stands, and with no list at all the shop opens as an ordinary one.
 */
export interface EstateHost { slug: string; domain: string | null }
type Db = { from: (table: string) => { select: (cols: string) => PromiseLike<{ data: unknown; error: unknown }> } }

const FRESH_MS = 60_000
let known: EstateHost[] | null = null
let readAt = 0
let reading: Promise<void> | null = null

/** Her own domain only once it points here: before that, sending visitors to it sends them nowhere. */
export const connectedDomain = (shop: { custom_domain?: string | null; custom_domain_verified?: boolean | null }): string | null =>
  (shop.custom_domain_verified === true && shop.custom_domain?.toLowerCase()) || null

export function hostsFrom(data: unknown): EstateHost[] {
  return (Array.isArray(data) ? data : []).flatMap((row) => {
    const joined = (row as { marketplace_shops?: unknown }).marketplace_shops
    const shop = (Array.isArray(joined) ? joined[0] : joined) as { slug?: string; custom_domain?: string | null; custom_domain_verified?: boolean | null } | null | undefined
    return shop?.slug ? [{ slug: shop.slug, domain: connectedDomain(shop) }] : []
  })
}

async function refresh(db: () => Db): Promise<void> {
  try {
    const { data, error } = await db().from('estate_sites').select('shop_id, marketplace_shops!inner(slug, custom_domain, custom_domain_verified)')
    if (error) throw error
    known = hostsFrom(data)
  } catch (error) {
    console.error('[estate] could not read the agencies:', error)
  } finally {
    readAt = Date.now() // a failure also waits a minute: a database in trouble is not asked on every request
    reading = null
  }
}

export async function estateFor(match: { slug: string } | { domain: string }, db: () => Db): Promise<EstateHost | null> {
  if (Date.now() - readAt > FRESH_MS) reading ??= refresh(db)
  if (!known && reading) await reading
  return known?.find((h) => ('slug' in match ? h.slug === match.slug : h.domain === match.domain.replace(/^www\./, '') || h.domain === match.domain)) ?? null
}

/** Her main address: her own domain when it is connected, else the one under ours. */
export const estateOrigin = (h: EstateHost): string => `https://${h.domain ?? `${h.slug}.miyagisanchez.com`}`
