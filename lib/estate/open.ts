import 'server-only'
/**
 * Opening an agency (real-estate-agency S5): anybody with an account, without asking us. It is a shop like any other (the
 * same plan, the same free months, the same address), whose site and panel are an agency's.
 *
 * A shop that already sells things keeps being a shop: turning it into an agency would take its products offline.
 */
import { auth } from '@clerk/nextjs/server'
import { activeShopHeader, ownShop } from '@/lib/active-shop'
import { ensureSupabaseShopMirror, type MedusaSellerForMirror } from '@/lib/provisioning'
import { notifyShopCreated } from '@/lib/shop-created-welcome'
import { getMedusaInternalBaseUrl } from '@/lib/medusa-internal'
import { db } from '@/lib/supabase'
import { areasFor } from './cities'
import { EMPTY_SITE, parseSite } from './site'
import { newFeedToken, refreshSite } from './store'

export type Opened = { ok: true; slug: string } | { ok: false; status: number; error: string }
const no = (status: number, error: string): Opened => ({ ok: false, status, error })

async function medusa(path: string, jwt: string, body?: unknown): Promise<Response> {
  return fetch(`${getMedusaInternalBaseUrl()}${path}`, {
    method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(20_000), ...(body ? { body: JSON.stringify(body) } : {}),
    headers: { 'Content-Type': 'application/json', 'x-publishable-api-key': process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? '', Authorization: `Bearer ${jwt}`, ...(await activeShopHeader()) },
  })
}

export async function openEstate(input: Record<string, unknown>): Promise<Opened> {
  const { userId, getToken } = await auth()
  const jwt = userId ? await getToken() : null
  if (!userId || !jwt) return no(401, 'Inicia sesión para abrir tu inmobiliaria.')

  // Everything is checked before anything is created.
  const ids = Array.isArray(input.cities) ? input.cities.filter((c): c is string => typeof c === 'string').slice(0, 20) : []
  const areas = await areasFor(String(input.state ?? ''), ids)
  const parsed = parseSite({ name: input.name, agent: input.agent, phone: input.phone, whatsapp: input.phone, areas, region_es: areas.length === 1 ? areas[0].name : String(input.state ?? '') }, EMPTY_SITE)
  if (!parsed.ok) return no(422, parsed.error)
  if (!parsed.site.name) return no(422, 'Escribe el nombre de la inmobiliaria.')

  const mine = await medusa('/store/sellers/me', jwt)
  let seller: MedusaSellerForMirror, created = false
  if (mine.ok) {
    seller = ((await mine.json()) as { seller: MedusaSellerForMirror }).seller
    if ((seller.metadata as { operating_market?: string } | null)?.operating_market === 'us') return no(422, 'Por ahora las inmobiliarias son solo para México.')
    const products = await medusa('/store/sellers/me/products?limit=1', jwt)
    if (!products.ok) return no(503, 'No pudimos revisar tu tienda. Intenta de nuevo.')
    if (((await products.json()) as { listings?: unknown[] }).listings?.length) return no(409, 'Tu tienda ya vende productos y seguiría siendo una tienda. Escríbenos y te abrimos otra para la inmobiliaria, con la misma cuenta.')
  } else if (mine.status === 404) {
    const made = await medusa('/store/sellers/me', jwt, { name: parsed.site.name, description: null, location: [areas[0].city, areas[0].state].join(', '), operating_market: 'mx' })
    const body = (await made.json().catch(() => ({}))) as { seller?: MedusaSellerForMirror }
    if (!made.ok || !body.seller) return no(502, 'No se pudo abrir. Intenta de nuevo.')
    seller = body.seller; created = true
  } else return no(503, 'No pudimos revisar tu cuenta. Intenta de nuevo.')

  const mirror = await ensureSupabaseShopMirror(seller, userId)
  const shopId = mirror?.id ?? (await ownShop(userId)).id
  if (!shopId) return no(502, 'No se pudo abrir. Intenta de nuevo.')
  const { error } = await db.from('estate_sites').insert({ shop_id: shopId, settings: { ...parsed.site, indexable: true }, feed_token: newFeedToken() })
  // Pressed twice: the first one stands.
  if (error && error.code !== '23505') { console.error('[estate] open:', error.message); return no(502, 'No se pudo abrir. Intenta de nuevo.') }
  refreshSite()
  if (created) await notifyShopCreated(userId, seller).catch((e) => console.error('[estate] welcome:', e))
  return { ok: true, slug: seller.slug }
}
