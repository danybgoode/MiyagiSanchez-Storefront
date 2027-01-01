/**
 * Where an agency works: its own list, anywhere in Mexico (real-estate-agency D2). Each area hangs from a city of Mercado
 * Libre's list, so an ad there always has a valid place; several areas may share one city (Cancún and its Zona Hotelera).
 */
import { slugify } from './text'

export interface Area { key: string; name: string; city: string; state: string; ml: string; lat: number | null; lng: number | null }
export const MAX_AREAS = 40

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const coord = (v: unknown, min: number, max: number) => (typeof v === 'number' && v >= min && v <= max ? v : null)

/** Mexico with a margin. A point in Spain is a typo, and portals would publish it. */
export const inMexico = (lat: number, lng: number): boolean => lat > 14.3 && lat < 32.9 && lng > -118.6 && lng < -86.5

export function parseAreas(raw: unknown): { ok: true; areas: Area[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'Elige al menos una zona.' }
  if (raw.length > MAX_AREAS) return { ok: false, error: `Máximo ${MAX_AREAS} zonas.` }
  const areas: Area[] = []
  for (const r of raw as Array<Record<string, unknown>>) {
    const name = text(r?.name, 60), city = text(r?.city, 60), state = text(r?.state, 40), ml = text(r?.ml, 80)
    const key = /^[a-z0-9-]{2,70}$/.test(String(r?.key)) ? String(r.key) : slugify(name)
    if (!name || !city || !state || !key || !/^[\w-]{6,80}$/.test(ml)) return { ok: false, error: 'Cada zona necesita nombre, ciudad y estado.' }
    if (areas.some((a) => a.key === key)) return { ok: false, error: `La zona «${name}» está repetida.` }
    areas.push({ key, name, city, state, ml, lat: coord(r.lat, 14, 33), lng: coord(r.lng, -119, -86) })
  }
  return { ok: true, areas }
}

/** By key, or by the name somebody typed or said. */
export function findArea(areas: readonly Area[], value: unknown): Area | null {
  if (typeof value !== 'string') return null
  const want = slugify(value)
  return areas.find((a) => a.key === value) ?? areas.find((a) => slugify(a.name) === want) ?? null
}
