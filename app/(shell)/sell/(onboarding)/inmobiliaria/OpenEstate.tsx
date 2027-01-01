'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/feedback/Banner'
import { Input, Pick } from '@/app/(shell)/shop/manage/inmobiliaria/_components/fields'
import CityPicker, { type City } from '@/app/components/estate/CityPicker'

export default function OpenEstate({ agent }: { agent: string }) {
  const [cities, setCities] = useState<City[]>([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!cities.length) { setProblem('Elige al menos una ciudad.'); return }
    setBusy(true); setProblem('')
    try {
      const res = await fetch('/api/estate/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(e.currentTarget)), state: cities[0].state, cities: cities.map((c) => c.id) }) })
      const body = (await res.json()) as { ok: boolean; error?: string }
      if (body.ok) { window.location.assign('/shop/manage/inmobiliaria/propiedades/nueva'); return }
      setProblem(body.error ?? 'No se pudo abrir. Intenta de nuevo.')
    } catch { setProblem('No hay conexión. Intenta de nuevo.') }
    setBusy(false)
  }
  return (
    <form onSubmit={submit} className="mx-auto grid max-w-xl gap-5 py-6">
      <div className="grid gap-2"><h1 className="text-2xl font-bold leading-tight">Abre tu inmobiliaria</h1><p className="text-[var(--fg-muted)]">Con estos datos tu sitio queda en línea. Todo se puede cambiar después.</p></div>
      <Input label="Nombre de la inmobiliaria" name="name" required minLength={3} maxLength={80} autoFocus />
      <Input label="Quién atiende" name="agent" defaultValue={agent} maxLength={80} />
      <Input label="Teléfono con WhatsApp" name="phone" type="tel" required autoComplete="tel" />
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Dónde vendes</legend>
        <CityPicker Pick={Pick} onState={() => setCities([])} onPick={(c) => { if (c) setCities((list) => (list.some((x) => x.id === c.id) ? list : [...list, c])) }} />
        {cities.length > 0 && <ul className="flex list-none flex-wrap gap-2 p-0">{cities.map((c) => <li key={c.id} className="chip"><span>{c.name}</span><button type="button" aria-label={`Quitar ${c.name}`} className="-mr-2 grid size-7 place-items-center" onClick={() => setCities((l) => l.filter((x) => x.id !== c.id))}><i className="iconoir-xmark" aria-hidden /></button></li>)}</ul>}
        <p className="text-xs text-[var(--fg-muted)]">Puedes elegir varias ciudades. Después agregas colonias o zonas.</p>
      </fieldset>
      {problem && <Banner variant="danger">{problem}</Banner>}
      <div><Button variant="primary" size="lg" type="submit" loading={busy}>Abrir mi sitio</Button></div>
    </form>
  )
}
