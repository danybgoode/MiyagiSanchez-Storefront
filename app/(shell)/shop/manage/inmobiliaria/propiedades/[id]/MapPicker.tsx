'use client'
/* eslint-disable @next/next/no-img-element -- map tiles, already 256 px */
import { useEffect, useRef, useState } from 'react'
import { pointFromText, project, unproject, TILE } from '@/lib/estate/map'

/**
 * Move the map until the pin stands on the house: the same gesture as ordering a taxi. No map library: twelve tiles of
 * OpenStreetMap and two formulas. Nothing is saved until she places it, so a centre of town is never taken for the house.
 */
export default function MapPicker({ lat, lng, center, onMove }: { lat: number | null; lng: number | null; center: { lat: number; lng: number } | null; onMove: () => void }) {
  const placedAtStart = lat != null && lng != null
  const [at, setAt] = useState(() => (placedAtStart ? { lat: lat!, lng: lng! } : center ?? { lat: 21.5, lng: -99 }))
  const [placed, setPlaced] = useState(placedAtStart)
  const [zoom, setZoom] = useState(placedAtStart ? 16 : center ? 13 : 5)
  const [size, setSize] = useState({ w: 640, h: 340 })
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  useEffect(() => {
    const el = box.current!, watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const c = project(at, zoom), left = c.x - size.w / 2, top = c.y - size.h / 2
  const go = (x: number, y: number) => { setAt(unproject({ x, y }, zoom)); setPlaced(true); onMove() }
  const tiles: Array<{ x: number; y: number }> = []
  for (let x = Math.floor(left / TILE); x <= Math.floor((left + size.w) / TILE); x++) for (let y = Math.floor(top / TILE); y <= Math.floor((top + size.h) / TILE); y++) if (y >= 0 && y < 2 ** zoom) tiles.push({ x, y })
  const step = (dx: number, dy: number) => go(c.x + dx, c.y + dy)
  const KEYS: Record<string, [number, number]> = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] }
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Mueve el mapa hasta que la marca quede sobre la propiedad</p>
      <div
        ref={box} tabIndex={0} role="application" aria-label="Mapa: usa las flechas para moverlo" data-testid="estate-map"
        className="relative h-[340px] cursor-grab touch-none select-none overflow-hidden rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface-muted)] active:cursor-grabbing"
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button, a')) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: c.x, py: c.y } }}
        onPointerMove={(e) => { const s = drag.current; if (s) go(s.px - (e.clientX - s.x), s.py - (e.clientY - s.y)) }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        onKeyDown={(e) => { const k = KEYS[e.key]; if (k) { e.preventDefault(); step(...k) } }}
      >
        {tiles.map((t) => <img key={`${zoom}/${t.x}/${t.y}`} alt="" draggable={false} width={TILE} height={TILE} src={`https://tile.openstreetmap.org/${zoom}/${((t.x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom}/${t.y}.png`} className="pointer-events-none absolute max-w-none" style={{ left: t.x * TILE - left, top: t.y * TILE - top }} />)}
        <i className="iconoir-map-pin pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full text-4xl" style={{ color: placed ? 'var(--danger)' : 'var(--fg-muted)' }} aria-hidden />
        <div className="absolute right-2 top-2 grid gap-1">
          <button type="button" aria-label="Acercar" className="btn btn-secondary btn-sm" onClick={() => setZoom((z) => Math.min(19, z + 1))}><i className="iconoir-plus" aria-hidden /></button>
          <button type="button" aria-label="Alejar" className="btn btn-secondary btn-sm" onClick={() => setZoom((z) => Math.max(5, z - 1))}><i className="iconoir-minus" aria-hidden /></button>
        </div>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="absolute bottom-0 right-0 bg-[var(--bg-elevated)] px-1.5 text-xs">© OpenStreetMap</a>
      </div>
      <input className="input" aria-label="Enlace o coordenadas de Google Maps" placeholder="O pega aquí las coordenadas de Google Maps" onChange={(e) => { const p = pointFromText(e.target.value); if (p) { setAt(p); setZoom(17); setPlaced(true); onMove() } }} />
      {!placed && <p className="text-xs text-[var(--fg-muted)]">Todavía no has puesto el punto.</p>}
      <input type="hidden" name="lat" value={placed ? at.lat.toFixed(6) : ''} /><input type="hidden" name="lng" value={placed ? at.lng.toFixed(6) : ''} />
    </div>
  )
}
