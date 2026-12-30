import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { buyerOrderAuth } from '@/lib/buyer-order-auth'
import { getSellableListing } from '@/lib/sellable-listing'
import { paidOrderFor, type BuyerOrder } from '@/lib/digital-download-access'
import { readDigitalFile, signDigitalFile } from '@/lib/digital-file'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''
const LINK_SECONDS = 3600

/** GET /api/sell/listing/[id]/download — `id` is the Medusa product id; `?order=` names the order of a buyer without an account. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { userId, getToken } = await auth()
  const listing = await getSellableListing(id)
  if (!listing) return NextResponse.json({ error: 'Anuncio no encontrado.' }, { status: 404 })
  if (listing.listing_type !== 'digital') return NextResponse.json({ error: 'Este anuncio no tiene archivo digital.' }, { status: 400 })

  if (!userId || listing.shop?.clerk_user_id !== userId) {
    const jwt = userId ? await getToken() : null
    const orderId = req.nextUrl.searchParams.get('order')
    const linked = orderId ? await buyerOrderAuth(orderId) : null
    if (!jwt && !linked) return NextResponse.json({ error: 'Inicia sesión con la cuenta de tu compra.', code: 'PAYMENT_REQUIRED' }, { status: 402 })
    const res = await fetch(`${MEDUSA_BASE}/store/buyer/me/orders${linked ? `/${orderId}` : ''}`, {
      headers: { 'x-publishable-api-key': MEDUSA_PUB_KEY, ...(linked ? linked.headers : { Authorization: `Bearer ${jwt}` }) },
      cache: 'no-store',
    }).catch(() => null)
    // "Could not check" is not "did not pay".
    if (!res?.ok) return NextResponse.json({ error: 'No pudimos revisar tus compras. Intenta de nuevo.' }, { status: 503 })
    const { orders, order } = await res.json() as { orders?: BuyerOrder[]; order?: BuyerOrder }
    if (!paidOrderFor(id, orders ?? (order ? [order] : []))) {
      return NextResponse.json({ error: 'Compra este producto para obtener el enlace de descarga.', code: 'PAYMENT_REQUIRED' }, { status: 402 })
    }
  }

  const file = readDigitalFile(listing.metadata)
  if (!file) return NextResponse.json({ error: 'Archivo no disponible.' }, { status: 404 })
  const url = await signDigitalFile(file, LINK_SECONDS)
  if (!url) return NextResponse.json({ error: 'Error al generar enlace de descarga.' }, { status: 500 })
  return NextResponse.json({ url, name: file.name, expiresIn: LINK_SECONDS })
}
