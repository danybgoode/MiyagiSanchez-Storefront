'use client'

import { useState } from 'react'
import type { StockPlace, VariantStock } from '@/lib/stock-locations'

function PlaceRow({ place, save }: { place: StockPlace; save: (quantity: number) => Promise<string | null> }) {
  const [raw, setRaw] = useState(String(place.available))
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setState('saving')
    const problem = await save(Number(raw))
    setError(problem)
    setState(problem ? 'idle' : 'saved')
  }

  return (
    <li className="py-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="flex-1 min-w-32 text-sm break-words">{place.name}</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label={place.name}
          value={raw}
          onChange={(e) => { setRaw(e.target.value.replace(/[^0-9]/g, '')); setState('idle') }}
          className="w-24 border border-[var(--color-border)] rounded-[var(--r-sm)] px-3 py-1.5 text-sm bg-[var(--fg-inverse)]"
        />
        <button
          type="button"
          onClick={submit}
          disabled={state === 'saving' || raw === '' || Number(raw) === place.available}
          className="bg-[var(--color-accent)] text-white font-semibold px-4 py-1.5 rounded-[var(--r-md)] text-xs disabled:opacity-50"
        >
          {state === 'saving' ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      {place.reserved > 0 && (
        <p className="text-xs text-[var(--color-muted)]"><span>{place.reserved}</span> <span>vendidas, por entregar</span></p>
      )}
      <p role="status" className="text-xs text-green-700">{state === 'saved' ? 'Cantidad guardada.' : ''}</p>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </li>
  )
}

/** Units for sale of one variant in each of the shop's places. Each count saves on its own, right away. */
export default function StockByPlace({ productId, initial }: { productId: string; initial: VariantStock }) {
  const [stock, setStock] = useState(initial)

  async function save(locationId: string, quantity: number): Promise<string | null> {
    try {
      const res = await fetch(`/api/sell/listing/${productId}/stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variant_id: stock.variant_id, location_id: locationId, quantity }),
      })
      const data = await res.json() as { variants?: VariantStock[]; error?: string }
      const next = data.variants?.find((v) => v.variant_id === stock.variant_id)
      if (!res.ok || !next) return data.error ?? 'No se pudo guardar. Intenta de nuevo.'
      setStock(next)
      return null
    } catch {
      return 'Sin conexión. Verifica tu internet e inténtalo de nuevo.'
    }
  }

  return (
    <div>
      <p className="text-sm font-medium text-[var(--color-text)]">Piezas a la venta en cada ubicación</p>
      <ul className="divide-y divide-[var(--color-border)]">
        {stock.locations.map((p) => <PlaceRow key={p.location_id} place={p} save={(q) => save(p.location_id, q)} />)}
      </ul>
      <p className="text-xs text-[var(--color-muted)] mt-1">
        <span>En total:</span> <span>{stock.total ?? 0}</span>. <span>Un pedido no puede juntar piezas de dos ubicaciones en un mismo producto.</span>
      </p>
    </div>
  )
}
