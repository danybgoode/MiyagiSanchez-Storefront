/**
 * GET /api/ucp/catalog/:id
 *
 * Returns full UCP listing detail for a single listing.
 * Data source: Medusa headless backend via /store/listings/:id.
 */

import { hiddenFromAssistants, hiddenFromUsBoard } from '@/lib/us-board'
import { NextRequest, NextResponse } from 'next/server'
import { toUcpListing } from '@/lib/ucp/schema'
import { embedKeyFromRequest, isEmbedRequest, resolveEmbedShop } from '@/lib/embed-auth'
import { checkRateLimit, getClientIp } from '@/lib/ratelimit'
import { getPriceGrid, getShop } from '@/lib/listings'
import { isEnabled } from '@/lib/flags'
import type { Listing } from '@/lib/types'
import { isMarketUnavailable, planMarketCatalogRead, verifyMarketFilter } from '@/lib/market-catalog'
import { PROCESS_MARKET_ENV, resolvePublishableKeyForMarket } from '@/lib/market-medusa'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  // The widget sends its key in a header: a browser asks first, and a header missing here blocks the whole widget.
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-miyagi-embed-key',
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const baseUrl = req.headers.get('origin') ?? 'https://miyagisanchez.com'
  // us-board S4.2: the widget on a maker's own site sends its shop's key and no market, and the default market is Mexico,
  // so every US widget answered "not found". The key names one shop; that shop's market is the one to read.
  const embedSlug = (await resolveEmbedShop(embedKeyFromRequest(req)))?.slug ?? null
  const embedMarket = embedSlug ? (await getShop(embedSlug))?.market_code : undefined
  const marketDecision = planMarketCatalogRead(req.nextUrl.searchParams.get('market') ?? embedMarket ?? null)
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

  // Widget traffic is rate-limited; agents/marketplace are not. No-op w/o Redis.
  if (isEmbedRequest(req)) {
    const rl = await checkRateLimit('embed', getClientIp(req))
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas solicitudes.' },
        { status: 429, headers: { ...CORS, 'Retry-After': String(rl.retryAfter) } },
      )
    }
  }

  if (!id || typeof id !== 'string') {
    return NextResponse.json({ error: 'Missing listing id' }, { status: 400, headers: CORS })
  }

  const res = await fetch(`${MEDUSA_BASE}/store/listings/${id}?${marketDecision.query}`, {
    headers: { 'x-publishable-api-key': publishableKey.token },
    next: { revalidate: 60 } as RequestInit['next'],
  })

  if (!res.ok) {
    return NextResponse.json({ error: 'Listing not found' }, { status: 404, headers: CORS })
  }

  const data = await res.json()
  const unconfirmedMarket = verifyMarketFilter(marketDecision.market, data)
  if (unconfirmedMarket) {
    return NextResponse.json(unconfirmedMarket, { headers: CORS })
  }
  const listing = data.listing as Listing
  // The AI switch is about assistants. A maker's own widget, showing that maker's own item, is not one.
  const ownWidget = embedSlug !== null && embedSlug === listing?.shop?.slug
  const code = marketDecision.market.code
  if (ownWidget ? hiddenFromUsBoard(code, listing?.shop) : hiddenFromAssistants(code, listing?.shop)) {
    return NextResponse.json({ error: 'Listing not found' }, { status: 404, headers: CORS })
  }
  const priceGrid = await getPriceGrid(
    listing.medusa_product_id ?? listing.id,
    marketDecision.market.code,
  )
  const inventoryChannelsEnabled = await isEnabled('catalog.inventory_channels_enabled')

  return NextResponse.json(
    toUcpListing(listing, baseUrl, priceGrid, inventoryChannelsEnabled, marketDecision.market.code),
    { headers: CORS },
  )
}
