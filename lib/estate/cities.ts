import 'server-only'
import list from './cities.json'
import type { Area } from './areas'
import { slugify } from './text'

/** Every state and city of Mexico, with Mercado Libre's own id (copied from their public list on 2027-01-01). */
const CITIES = list as unknown as Record<string, Array<[id: string, name: string]>>
export const STATE_NAMES = Object.keys(CITIES)
export const citiesOf = (state: string) => (Object.hasOwn(CITIES, state) ? CITIES[state].map(([id, name]) => ({ id, name })) : [])

/** The chosen cities as areas. The centre comes from the same public list; without it the area still works, with no point on the map. */
export async function areasFor(state: string, ids: readonly string[]): Promise<Area[]> {
  const picked = citiesOf(state).filter((c) => ids.includes(c.id))
  return Promise.all(picked.map(async ({ id, name }) => {
    const shown = name.split('/')[0]
    return { key: slugify(shown), name: shown, city: shown, state, ml: id, ...(await centreOf(id)) }
  }))
}

async function centreOf(id: string): Promise<{ lat: number | null; lng: number | null }> {
  const at = await fetch(`https://api.mercadolibre.com/classified_locations/cities/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(6000) })
    .then((r) => (r.ok ? r.json() : null)).then((c: { geo_information?: { location?: { latitude?: number; longitude?: number } } } | null) => c?.geo_information?.location ?? null).catch(() => null)
  return { lat: at?.latitude ?? null, lng: at?.longitude ?? null }
}

/** An area added in the panel arrives with its city and no point: the map needs somewhere to open. */
export const withCentres = (areas: readonly Area[]): Promise<Area[]> =>
  Promise.all(areas.map(async (a) => (a.lat == null && /^[\w-]{6,80}$/.test(String(a.ml)) ? { ...a, ...(await centreOf(a.ml)) } : a)))
