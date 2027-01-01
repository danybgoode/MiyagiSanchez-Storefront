import { NextRequest } from 'next/server'
import { advertisable } from '@/lib/estate/property'
import { metaFeed, proppitFeed } from '@/lib/estate/portals'
import { isPaused, listProperties, siteByFeedToken } from '@/lib/estate/store'
import { sellerOf } from '@/lib/estate/operations'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const FEEDS = { 'proppit.xml': ['application/xml; charset=utf-8', proppitFeed], 'meta.csv': ['text/csv; charset=utf-8', metaFeed] } as const

/**
 * GET /api/estate/feeds/proppit.xml?k=<secret> — the agency's real, published properties for a portal to read daily (D12, D14).
 * 🚨 A failed read answers 503, never an empty list: a portal takes «no properties» as «remove them all».
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params
  const feed = Object.hasOwn(FEEDS, name) ? FEEDS[name as keyof typeof FEEDS] : null
  if (!feed) return new Response('Not found', { status: 404 })
  try {
    const site = await siteByFeedToken(req.nextUrl.searchParams.get('k') ?? '')
    if (!site) return new Response('Not found', { status: 404 })
    // A paused agency's ads come down everywhere, not only on its own site.
    const rows = (await isPaused(site.slug)) ? [] : advertisable(await listProperties(site))
    return new Response(feed[1](sellerOf(site), rows), { headers: { 'content-type': feed[0], 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } })
  } catch (error) {
    console.error('[estate] feed', name, error)
    return new Response('Unavailable', { status: 503, headers: { 'retry-after': '600' } })
  }
}
