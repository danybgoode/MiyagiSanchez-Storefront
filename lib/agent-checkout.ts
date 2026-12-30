import 'server-only'
/**
 * POST /api/stripe/checkout and /api/mp/checkout — the two payment-link addresses we publish to agents (manifest,
 * capabilities, `checkout_urls`, the MCP `create_checkout` tool).
 *
 * They used to build their own provider session and save the order in Supabase, where no seller could see it. They
 * now open the same Medusa cart as the website, so an agent's purchase is an ordinary order. Published for Mexico
 * only: a US listing goes through /api/ucp/checkout-session.
 */
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { db } from '@/lib/supabase'
import { getSellableListing } from '@/lib/sellable-listing'
import { isShopClaimed } from '@/lib/claim'
import { isSeatedEvent } from '@/lib/event-seats'
import { startCheckout } from '@/lib/cart'
import { CheckoutStartError } from '@/lib/checkout-error'
import { agentCheckoutTarget, checkoutPageUrl } from '@/lib/agent-checkout-target'

const refuse = (status: number, code: string, error: string) => NextResponse.json({ error, code }, { status })

/** Agents may still hold an old listing id; Medusa's product id is the real one. */
async function productIdFor(listingId: string): Promise<string | null> {
  if (listingId.startsWith('prod_')) return listingId
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) return null
  const { data } = await db.from('marketplace_listings').select('medusa_product_id').eq('id', listingId).maybeSingle()
  return (data?.medusa_product_id as string | null) ?? null
}

export async function agentCheckout(req: NextRequest, provider: 'stripe' | 'mercadopago'): Promise<NextResponse> {
  let body: { listingId?: unknown; buyerEmail?: unknown; offerId?: unknown }
  try { body = await req.json() } catch { return refuse(400, 'INVALID_BODY', 'Datos inválidos.') }
  if (typeof body?.listingId !== 'string' || !body.listingId) return refuse(400, 'LISTING_REQUIRED', 'listingId requerido.')
  const offerId = typeof body.offerId === 'string' && body.offerId ? body.offerId : null

  const productId = await productIdFor(body.listingId)
  const listing = productId ? await getSellableListing(productId) : null
  if (!productId || !listing || listing.status !== 'active') return refuse(404, 'LISTING_NOT_FOUND', 'Anuncio no encontrado.')
  if (!isShopClaimed(listing.shop)) return refuse(422, 'SHOP_UNCLAIMED', 'Este anuncio aún no tiene vendedor registrado.')
  if (!listing.price_cents || listing.price_cents <= 0) return refuse(422, 'NO_PRICE', 'Este anuncio no tiene precio definido.')
  if (listing.in_stock === false) return refuse(409, 'OUT_OF_STOCK', 'Este anuncio está agotado.')

  const target = agentCheckoutTarget({
    listingType: listing.listing_type,
    seatedEvent: isSeatedEvent({ attrs: listing.attrs, manage_inventory: listing.manage_inventory, allow_backorder: listing.allow_backorder }),
    offerId,
  })
  if (target === 'page') {
    const origin = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://miyagisanchez.com'
    return NextResponse.json({ checkoutUrl: checkoutPageUrl(origin, { listingId: productId, provider, offerId }), step: 'choose_delivery' })
  }

  const { userId, getToken } = await auth()
  try {
    const result = await startCheckout({
      productId,
      provider,
      channel: 'agent',
      market: 'mx',
      buyerEmail: typeof body.buyerEmail === 'string' && body.buyerEmail ? body.buyerEmail : undefined,
      clerkJwt: (await getToken()) ?? undefined,
      buyerClerkUserId: userId ?? undefined,
      ...(listing.listing_type === 'digital' ? { fulfillmentMethod: 'digital' as const } : {}),
    })
    if (!result.redirect_url) return refuse(502, 'NO_PAYMENT_LINK', 'El proveedor no devolvió un enlace de pago.')
    return NextResponse.json({ checkoutUrl: result.redirect_url, url: result.redirect_url, step: 'pay' })
  } catch (e) {
    console.error('[agent-checkout] failed:', productId, provider, e)
    return refuse(422, (e instanceof CheckoutStartError ? e.code : null) ?? 'CHECKOUT_FAILED', e instanceof Error ? e.message : 'No se pudo iniciar el pago.')
  }
}
