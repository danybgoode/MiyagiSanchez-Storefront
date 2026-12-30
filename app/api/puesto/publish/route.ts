import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { checkRateLimit } from '@/lib/ratelimit'
import { screenText } from '@/lib/prompt-to-shop/screen'
import { screenDeps } from '@/lib/prompt-to-shop/screen-server'
import { screenChunksFor } from '@/lib/prompt-to-shop/intake'
import { ingestImageUrls } from '@/lib/image-ingest'
import { buildCreateBody, createSellerProduct } from '@/lib/seller-product-create'
import { validatePuestoListing, puestoRow, puestoUrl, puestoListingUrl } from '@/lib/puesto'
import { openPuesto, puestoGate } from '@/lib/puesto-server'
import { publicUrl } from '@/lib/request-origin'
import { activeShopHeader } from '@/lib/active-shop'

/**
 * POST /api/puesto/publish — the «Publicar» on /puesto (epic puesto-tier, screens 3–5).
 *
 * Signed in only: the visitor signs up AT this button, never before. The order matters and every step can refuse:
 *   validate (pure) → rate limit → open the Puesto (or find their shop) → the 15-listing cap → the prohibited-goods
 *   screen → bring the photo into the asset pipeline → create the listing through the importer's own create path.
 * The cap is checked BEFORE the screen and the image work, so a full Puesto spends nothing.
 *
 * Returns the Puesto's public link, the new listing's own link (what the done screen shares) and whether this was its FIRST live listing — the event the campaign is paid on.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const PUB_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''
const NO_STORE = { 'Cache-Control': 'private, no-store' }
const PROHIBITED = 'Esto no se puede publicar en Miyagi Sánchez (por ejemplo medicamentos controlados, armas o réplicas).'

export async function POST(req: NextRequest) {
  const { userId, getToken } = await auth()
  if (!userId) return NextResponse.json({ error: 'Entra o crea tu cuenta para publicar.', code: 'auth' }, { status: 401, headers: NO_STORE })
  const clerkJwt = await getToken()
  if (!clerkJwt) return NextResponse.json({ error: 'Entra de nuevo para publicar.', code: 'auth' }, { status: 401, headers: NO_STORE })

  const body = await req.json().catch(() => null)
  const v = validatePuestoListing(body, process.env.R2_PUBLIC_URL ?? null)
  if (!v.ok) return NextResponse.json({ error: v.error, field: v.field, code: 'invalid' }, { status: 422, headers: NO_STORE })

  if (!(await checkRateLimit('puesto_publish', userId)).allowed) {
    return NextResponse.json({ error: 'Vas muy rápido. Espera un momento e inténtalo de nuevo.', code: 'rate' }, { status: 429, headers: NO_STORE })
  }

  const puesto = await openPuesto(userId, clerkJwt)
  if (!puesto.ok) return NextResponse.json({ error: puesto.error, code: 'open' }, { status: puesto.status, headers: NO_STORE })

  const gate = await puestoGate(userId, clerkJwt, 1)
  if (gate.kind === 'full') return NextResponse.json({ error: gate.message, code: 'puesto_full', live: gate.live }, { status: 409, headers: NO_STORE })
  if (gate.kind === 'unavailable') return NextResponse.json({ error: 'No pudimos contar tus cosas publicadas. Inténtalo en un momento.', code: 'count' }, { status: 503, headers: NO_STORE })

  const { row, metadata } = puestoRow(v.listing)
  for (const text of screenChunksFor('Una cosa que alguien publica en su Puesto', [row])) {
    const verdict = await screenText(text, screenDeps()).catch(() => ({ verdict: 'unavailable' as const, reason: 'threw' }))
    if (verdict.verdict === 'refuse' && verdict.kind === 'prohibited') {
      return NextResponse.json({ error: PROHIBITED, code: 'prohibited' }, { status: 422, headers: NO_STORE })
    }
  }

  const ingest = await ingestImageUrls(userId, row.images ?? [], row.title)
  const created = await createSellerProduct(clerkJwt, buildCreateBody(row, ingest.images, { metadata }))
  if (!created.ok) {
    console.error('[puesto] create failed', puesto.slug, created.status, created.message)
    return NextResponse.json({ error: created.message ?? 'No pudimos publicarlo. Inténtalo de nuevo.', code: 'create' }, { status: created.status >= 400 && created.status < 500 ? created.status : 502, headers: NO_STORE })
  }

  // Made to order = Medusa's own «sobre pedido» (manage_inventory + allow_backorder), so one order does not sell the
  // listing out (fresh review, PR #513). Best effort: the backend gates `backorder` behind
  // `catalog.inventory_channels_enabled` (423 while off) — the listing then stays an ordinary product, said in the log.
  if (v.listing.mode === 'pedido') {
    const r = await fetch(`${MEDUSA_BASE}/store/sellers/me/products/${encodeURIComponent(created.productId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-publishable-api-key': PUB_KEY, Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) },
      body: JSON.stringify({ inventory_mode: 'backorder', dispatch_estimate: v.listing.leadDays ? `${v.listing.leadDays}d` : null }),
    }).catch(() => null)
    if (!r?.ok) console.error('[puesto] sobre pedido not set', created.productId, r?.status ?? 'network')
  }

  // First listing: either the Puesto opened just now, or it had nothing live before this one.
  const firstListing = puesto.opened || (gate.kind === 'ok' && gate.live === 0)
  console.info('[puesto] published', JSON.stringify({ slug: puesto.slug, product: created.productId, mode: v.listing.mode, first: firstListing, puesto: puesto.isPuesto }))
  return NextResponse.json({
    ok: true,
    productId: created.productId,
    slug: puesto.slug,
    url: puestoUrl(publicUrl('/').origin, puesto.slug),
    listingUrl: puestoListingUrl(publicUrl('/').origin, created.productId),
    opened: puesto.opened,
    firstListing,
    isPuesto: puesto.isPuesto,
  }, { headers: NO_STORE })
}
