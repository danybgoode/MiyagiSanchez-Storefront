'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { slugify } from '@/lib/estate/text'
import type { Area } from '@/lib/estate/areas'
import { Input, Pick } from '../_components/fields'
import CityPicker, { type City } from '@/app/components/estate/CityPicker'

/** Her zones. A new one hangs from a city of the list, and may carry its own name: «Zona Hotelera», in Cancún. */
export default function Areas({ areas, onChange }: { areas: Area[]; onChange: (next: Area[]) => void }) {
  const [open, setOpen] = useState(false)
  const [city, setCity] = useState<City | null>(null)
  const [name, setName] = useState('')
  const title = name.trim() || city?.name || '', taken = areas.some((a) => a.key === slugify(title))
  function add() {
    if (!city || !title || taken) return
    onChange([...areas, { key: slugify(title), name: title, city: city.name, state: city.state, ml: city.id, lat: null, lng: null }])
    setOpen(false); setCity(null); setName('')
  }
  return (
    <div className="grid gap-3">
      <p className="text-sm font-medium">Tus zonas</p>
      <ul className="flex list-none flex-wrap gap-2 p-0">{areas.map((a) => <li key={a.key} className="chip"><span>{a.name}</span><button type="button" aria-label={`Quitar ${a.name}`} className="-mr-2 grid size-7 place-items-center" disabled={areas.length === 1} onClick={() => onChange(areas.filter((x) => x.key !== a.key))}><i className="iconoir-xmark" aria-hidden /></button></li>)}</ul>
      {open ? (
        <div className="grid gap-3 rounded-[var(--r-md)] border border-[var(--border)] p-3">
          <CityPicker Pick={Pick} onPick={setCity} />
          <Input label="Nombre de la zona" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={city?.name ?? 'Centro'} hint="Déjalo vacío para usar el nombre de la ciudad." />
          {taken && <p className="text-sm text-[var(--danger)]">Ya tienes esa zona.</p>}
          <div className="flex gap-2"><Button type="button" disabled={!city || taken} onClick={add}>Agregar zona</Button><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button></div>
        </div>
      ) : <div><Button type="button" size="sm" onClick={() => setOpen(true)}>Agregar otra zona</Button></div>}
    </div>
  )
}
