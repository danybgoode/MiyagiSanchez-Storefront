'use client'

import { useState } from 'react'
import { SellerBreadcrumb } from '../SellerBreadcrumb'
import { locationAddress, type LocationInput, type StockLocation } from '@/lib/stock-locations'

const INPUT = 'w-full border border-[var(--color-border)] rounded-[var(--r-md)] px-3 py-2 text-sm bg-[var(--color-background)]'
const EMPTY = { name: '', address: '', city: '', province: '', postal_code: '' }

function LocationForm({ initial, submitLabel, onSubmit, onCancel }: {
  initial: Required<LocationInput>
  submitLabel: string
  /** Returns what went wrong, or null once saved. */
  onSubmit: (value: Required<LocationInput>) => Promise<string | null>
  onCancel?: () => void
}) {
  const [value, setValue] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof LocationInput) => (e: React.ChangeEvent<HTMLInputElement>) => setValue({ ...value, [key]: e.target.value })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const problem = await onSubmit(value)
    setSaving(false)
    setError(problem)
    if (!problem) setValue(initial)
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm">Nombre
        <input required value={value.name} onChange={set('name')} placeholder="Tienda Centro" maxLength={80} className={INPUT} />
      </label>
      <label className="block text-sm">Calle y número
        <input required value={value.address} onChange={set('address')} maxLength={200} autoComplete="street-address" className={INPUT} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">Ciudad o alcaldía
          <input value={value.city} onChange={set('city')} maxLength={80} className={INPUT} />
        </label>
        <label className="block text-sm">Estado
          <input value={value.province} onChange={set('province')} maxLength={80} className={INPUT} />
        </label>
        <label className="block text-sm">Código postal
          <input value={value.postal_code} onChange={set('postal_code')} maxLength={12} inputMode="numeric" className={INPUT} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium rounded-[var(--r-md)] bg-[var(--color-accent)] text-white hover:opacity-90 disabled:opacity-50">
          {saving ? 'Guardando…' : submitLabel}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="text-sm text-[var(--color-muted)] hover:underline">Cancelar</button>}
      </div>
    </form>
  )
}

export default function LocationsClient({ initial }: { initial: StockLocation[] | null }) {
  const [locations, setLocations] = useState(initial)
  const [editing, setEditing] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function send(path: string, method: 'POST' | 'PATCH', value: LocationInput) {
    setNotice(null)
    try {
      const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) })
      const data = await res.json() as { location?: StockLocation; stock?: { moved_units: number; failed_items: number } | null; error?: string }
      return res.ok && data.location
        ? { location: data.location, stock: data.stock, error: null }
        : { error: data.error ?? 'No se pudo guardar. Intenta de nuevo.' }
    } catch {
      return { error: 'Sin conexión. Verifica tu internet e inténtalo de nuevo.' }
    }
  }

  async function add(value: LocationInput) {
    const r = await send('/api/sell/locations', 'POST', value)
    if (!r.location) return r.error
    setLocations((prev) => [...(prev ?? []), r.location])
    setNotice(r.stock?.failed_items ? 'Ubicación guardada, pero algunos productos no se pasaron. Revisa su cantidad en Anuncios.'
      : r.stock?.moved_units ? 'Ubicación guardada. Tus piezas a la venta ya están aquí.'
      : 'Ubicación guardada.')
    return null
  }

  async function edit(id: string, value: LocationInput) {
    const r = await send(`/api/sell/locations/${id}`, 'PATCH', value)
    if (!r.location) return r.error
    setLocations((prev) => (prev ?? []).map((l) => (l.id === id ? r.location : l)))
    setEditing(null)
    setNotice('Ubicación guardada.')
    return null
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <SellerBreadcrumb className="mb-1" />
      <h1 className="text-xl sm:text-2xl font-bold mb-1">Ubicaciones</h1>
      <p className="text-sm text-[var(--color-muted)] mb-6">
        Los lugares donde guardas lo que vendes: tu local, una bodega, tu taller. Cada venta sale del lugar que tiene las piezas.
      </p>

      <div role="status">
        {notice && (
          <p className="text-sm bg-green-50 border border-green-200 text-green-700 rounded-[var(--r-md)] px-4 py-3 mb-6">
            {notice}
          </p>
        )}
      </div>

      {locations === null ? (
        <p role="alert" className="text-sm text-red-600">No pudimos cargar tus ubicaciones. Recarga la página en un momento.</p>
      ) : (
        <>
          {locations.length > 0 && (
            <ul className="space-y-2 mb-8">
              {locations.map((l) => (
                <li key={l.id} className="border border-[var(--color-border)] rounded-[var(--r-md)] px-4 py-3">
                  {editing === l.id ? (
                    <LocationForm
                      initial={{ name: l.name, address: l.address ?? '', city: l.city ?? '', province: l.province ?? '', postal_code: l.postal_code ?? '' }}
                      submitLabel="Guardar"
                      onSubmit={(value) => edit(l.id, value)}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-semibold break-words" translate="no">{l.name}</p>
                        <p className="text-sm text-[var(--color-muted)] break-words" translate="no">{locationAddress(l)}</p>
                        {l.main && locations.length > 1 && (
                          <p className="text-xs text-[var(--color-muted)] mt-1">Principal: aquí entran las piezas nuevas.</p>
                        )}
                      </div>
                      <button type="button" onClick={() => setEditing(l.id)} className="text-sm text-[var(--color-accent)] hover:underline shrink-0">Editar</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <section className="border border-[var(--color-border)] rounded-[var(--r-md)] p-5">
            <h2 className="font-semibold mb-1">{locations.length ? 'Agregar otra ubicación' : 'Agrega tu primera ubicación'}</h2>
            <p className="text-sm text-[var(--color-muted)] mb-4">
              {locations.length
                ? 'Empieza en cero. Después pones cuántas piezas hay al editar cada anuncio.'
                : 'Todas tus piezas a la venta pasan aquí. Los pedidos en curso no cambian.'}
            </p>
            <LocationForm initial={EMPTY} submitLabel="Agregar ubicación" onSubmit={add} />
          </section>
        </>
      )}
    </div>
  )
}
