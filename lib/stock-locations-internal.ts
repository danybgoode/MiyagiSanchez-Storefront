import 'server-only'
import type { LocationInput, StockLocation, VariantStock } from './stock-locations'

/** The agents' door to stock locations: the backend's internal routes, always for the shop the token belongs to. */
const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const INTERNAL_SECRET = process.env.MEDUSA_INTERNAL_SECRET ?? ''

type Result<T> = { ok: true; data: T } | { ok: false; status: number; error: string }

async function call<T>(method: 'GET' | 'POST' | 'PATCH', path: string, sellerSlug: string, body?: object): Promise<Result<T>> {
  if (!INTERNAL_SECRET) return { ok: false, status: 500, error: 'Internal secret not configured.' }
  const query = method === 'GET' ? `?seller_slug=${encodeURIComponent(sellerSlug)}` : ''
  try {
    const res = await fetch(`${MEDUSA_BASE}/internal/${path}${query}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': INTERNAL_SECRET },
      ...(method === 'GET' ? {} : { body: JSON.stringify({ ...body, seller_slug: sellerSlug }) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(60_000),
    })
    const data = await res.json().catch(() => null) as (T & { message?: string }) | null
    if (!res.ok || !data) return { ok: false, status: res.status, error: data?.message ?? `Error ${res.status}` }
    return { ok: true, data }
  } catch (e) {
    console.error('[stock-locations] backend call failed', path, e)
    return { ok: false, status: 502, error: 'No se pudo conectar con el inventario. Intenta de nuevo.' }
  }
}

const productStock = (id: string) => `seller-products/${encodeURIComponent(id)}/stock`

export const listLocations = (slug: string) =>
  call<{ locations: StockLocation[] }>('GET', 'seller-locations', slug)
export const createLocation = (slug: string, input: LocationInput) =>
  call<{ location: StockLocation; stock: { moved_units: number; failed_items: number } | null }>('POST', 'seller-locations', slug, input)
export const updateLocation = (slug: string, id: string, input: LocationInput) =>
  call<{ location: StockLocation }>('PATCH', `seller-locations/${encodeURIComponent(id)}`, slug, input)
export const readStock = (slug: string, productId: string) =>
  call<{ variants: VariantStock[] }>('GET', productStock(productId), slug)
export const setStock = (slug: string, productId: string, input: { variant_id?: string; location_id: string; quantity: number }) =>
  call<{ variants: VariantStock[] }>('POST', productStock(productId), slug, input)
