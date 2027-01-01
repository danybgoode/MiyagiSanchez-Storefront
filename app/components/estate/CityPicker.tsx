'use client'
import { useEffect, useState, type ComponentType } from 'react'

export interface City { id: string; name: string; state: string }
type PickProps = { label: string; empty?: string; options: ReadonlyArray<readonly [string, string]>; value?: string; disabled?: boolean; onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void }

/** State, then city. 2,500 cities stay on the server until a state is chosen. */
export default function CityPicker({ Pick, onPick, onState }: { Pick: ComponentType<PickProps>; onPick: (c: City | null) => void; onState?: (state: string) => void }) {
  const [states, setStates] = useState<string[]>([])
  const [state, setState] = useState('')
  const [cities, setCities] = useState<Array<{ id: string; name: string }>>([])
  const [id, setId] = useState('')
  useEffect(() => { fetch('/api/estate/cities').then((r) => r.json()).then((d: { states: string[] }) => setStates(d.states)).catch(() => {}) }, [])
  function choose(next: string) {
    setState(next); setId(''); setCities([]); onPick(null); onState?.(next)
    if (next) fetch(`/api/estate/cities?state=${encodeURIComponent(next)}`).then((r) => r.json()).then((d: { cities: typeof cities }) => setCities(d.cities)).catch(() => {})
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Pick label="Estado" empty="Elige" value={state} options={states.map((s) => [s, s] as const)} onChange={(e) => choose(e.target.value)} />
      <Pick label="Ciudad" empty="Elige" value={id} disabled={!cities.length} options={cities.map((c) => [c.id, c.name.split('/')[0]] as const)} onChange={(e) => { setId(e.target.value); const c = cities.find((x) => x.id === e.target.value); onPick(c ? { id: c.id, name: c.name.split('/')[0], state } : null) }} />
    </div>
  )
}
