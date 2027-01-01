/** The two formulas of every web map (Web Mercator), and reading a place out of what somebody pastes. Pure. */
import { inMexico } from './areas'

export const TILE = 256
export interface Point { lat: number; lng: number }
export function project({ lat, lng }: Point, zoom: number): { x: number; y: number } {
  const size = TILE * 2 ** zoom, s = Math.sin((lat * Math.PI) / 180)
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size }
}
export function unproject({ x, y }: { x: number; y: number }, zoom: number): Point {
  const size = TILE * 2 ** zoom
  return { lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI, lng: (x / size) * 360 - 180 }
}

/** «20.6296, -87.0739» or a long Google Maps address. The pin (`!3d…!4d…`) wins over the camera (`@…`). */
export function pointFromText(text: string): Point | null {
  const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(text) ?? /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(text) ?? /(-?\d{1,2}\.\d+)\s*(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i.exec(text)
  if (!m) return null
  const lat = Number(m[1]), lng = Number(m[2])
  return inMexico(lat, lng) ? { lat, lng } : null
}
