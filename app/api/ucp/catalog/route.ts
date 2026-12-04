/**
 * GET /api/ucp/catalog
 *
 * Public machine-readable catalog for AI agents, MCP clients, and third-party integrations.
 * Returns listings in the UCP format with actions, trust signals, and schema.org markup.
 * Data source: Medusa headless backend via /store/listings.
 *
 * Query params:
 *   q            - full-text search
 *   category     - autos | inmuebles | electronica | hogar | moda | deportes | servicios | mascotas | herramientas | negocios | otros
 *   listing_type - product | service | rental | digital | subscription
 *   state        - selected market's state name
 *   location     - city / neighborhood (partial match)
 *   condition    - new | like_new | good | fair | parts
 *   min_price    - minimum amount in the selected market currency (not cents)
 *   max_price    - maximum amount in the selected market currency
 *   limit        - 1–50, default 20
 *   sort         - reciente (default) | precio_asc | precio_desc | popular | year_desc | year_asc | marca
 *   brand        - car marca (alias/casing-aware, e.g. "Volkswagen" also matches "VW")
 *   model        - car modelo (partial match)
 *   year_from    - car year (>=)
 *   year_to      - car year (<=)
 *   km_from      - odometer km (>=)
 *   km_to        - odometer km (<=)
 *   transmission - automatico | manual | cvt
 *   fuel         - gasolina | diesel | hibrido | electrico | gas_lp
 */

import { boardPage, forAssistants } from '@/lib/us-board'
import { NextRequest, NextResponse } from 'next/server'
import { toUcpListing } from '@/lib/ucp/schema'
import { isEmbedRequest } from '@/lib/embed-auth'
import { checkRateLimit, getClientIp } from '@/lib/ratelimit'
import { CACHE, storefrontCacheControl } from '@/lib/cache-policy'
import { getPriceGrid } from '@/lib/listings'
import { isEnabled } from '@/lib/flags'
import type { Listing } from '@/lib/types'
import { isMarketUnavailable, planMarketCatalogRead, verifyMarketFilter } from '@/lib/market-catalog'
import { PROCESS_MARKET_ENV, resolvePublishableKeyForMarket } from '@/lib/market-medusa'

const MAX_LIMIT = 50
const DEFAULT_LIMIT = 20

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': storefrontCacheControl(CACHE.CATALOG),
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}

export async function GET(req: NextRequest) {
  // Embed-marked requests (the public widget) are rate-limited; the marketplace
  // and AI agents hitting the same endpoint are not. No-op without Redis.
  if (isEmbedRequest(req)) {
    const rl = await checkRateLimit('embed', getClientIp(req))
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas solicitudes.' },
        { status: 429, headers: { ...CORS, 'Retry-After': String(rl.retryAfter) } },
      )
    }
  }

  const { searchParams } = new URL(req.url)
  const origin = req.headers.get('origin') ?? 'https://miyagisanchez.com'
  const baseUrl = origin.startsWith('http') ? origin : 'https://miyagisanchez.com'
  const marketDecision = planMarketCatalogRead(searchParams.get('market'))
  if (isMarketUnavailable(marketDecision)) {
    return NextResponse.json(marketDecision, { headers: CORS })
  }
  const publishableKey = resolvePublishableKeyForMarket(marketDecision.market.code, PROCESS_MARKET_ENV)
  if (publishableKey.status !== 'resolved') {
    return NextResponse.json({
      unavailable: true,
      market_code: marketDecision.market.code,
      marketplace_status: marketDecision.market.marketplace_status,
      reason: 'market_filter_unavailable',
    }, { status: 503, headers: CORS })
  }

  const rawLimit = parseInt(searchParams.get('limit') ?? String(DEFAULT_LIMIT))
  const limit = Math.min(Math.max(1, isNaN(rawLimit) ? DEFAULT_LIMIT : rawLimit), MAX_LIMIT)

  // Forward all filter params to Medusa /store/listings
  const forwardParams = new URLSearchParams()
  for (const [key, val] of searchParams.entries()) {
    if (val && key !== 'market') forwardParams.set(key, val)
  }
  forwardParams.set('market', marketDecision.market.code)
  forwardParams.set('limit', String(limit))
  forwardParams.set('sort', searchParams.get('sort') ?? 'reciente')
  // UCP and Medusa both accept min/max in the selected currency's major units;
  // the backend converts those amounts to integer cents internally.

  const readCatalog = async (overrides: Record<string, string> = {}) => {
    const query = new URLSearchParams(forwardParams)
    for (const [key, value] of Object.entries(overrides)) query.set(key, value)
    const res = await fetch(`${MEDUSA_BASE}/store/listings?${query.toString()}`, {
      headers: { 'x-publishable-api-key': publishableKey.token },
      next: { revalidate: CACHE.CATALOG } as RequestInit['next'],
    })
    if (!res.ok) {
      return { refused: NextResponse.json({ error: 'Catalog unavailable', detail: `Medusa: ${res.status}` }, { status: 503, headers: CORS }) }
    }
    const data = await res.json() as { listings?: Listing[]; total?: number }
    const unconfirmedMarket = verifyMarketFilter(marketDecision.market, data)
    if (unconfirmedMarket) return { refused: NextResponse.json(unconfirmedMarket, { headers: CORS }) }
    return { listings: data.listings ?? [], total: data.total ?? 0 }
  }

  let catalog: { listings: Listing[]; total: number }
  if (marketDecision.market.code === 'us') {
    // us-board decisions 4 and 5, S2.5: on the board, and from a shop that lets AI assistants read it. Filtered whole, then paged.
    let refused: NextResponse | null = null
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1') || 1)
    const board = await boardPage<Listing>(async (p, size) => {
      const read = await readCatalog({ page: String(p), limit: String(size) })
      if (read.refused) { refused = read.refused; throw new Error('us catalog refused') }
      return read.listings
    }, (rows) => forAssistants('us', rows).listings, page, limit).catch((error) => { if (refused) return null; throw error })
    if (!board) return refused!
    catalog = board
  } else {
    const read = await readCatalog()
    if (read.refused) return read.refused
    catalog = read
  }
  const { listings } = catalog
  const inventoryChannelsEnabled = await isEnabled('catalog.inventory_channels_enabled')
  // Price-grid per item (custom-print-products S4 · 4.2 — exposes configurator
  // options/tiers to agents). `limit` already caps the page, and getPriceGrid
  // is cache-backed, so this stays cheap; null for an ordinary listing.
  const items = await Promise.all(listings.map(async (l: Listing) =>
    toUcpListing(
      l,
      baseUrl,
      await getPriceGrid(l.medusa_product_id ?? l.id, marketDecision.market.code),
      inventoryChannelsEnabled,
      marketDecision.market.code,
    )))

  return NextResponse.json(
    {
      items,
      market_code: marketDecision.market.code,
      total: catalog.total,
      limit,
      cursor: null,
      _meta: {
        api: 'miyagisanchez-ucp',
        version: '1.0',
        docs: `${baseUrl}/api/ucp/manifest`,
      },
    },
    { headers: CORS }
  )
}
