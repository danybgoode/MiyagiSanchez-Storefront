'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { STAGE_KEYS, type Stage } from '@/lib/estate/catalog'
import type { LeadEvent } from '@/lib/estate/store'
import { Area, Input, Section } from '../../_components/fields'
import { STAGE } from '../../_components/labels'
import { usePanel } from '../../_components/usePanel'
import When from '../../_components/When'

export default function LeadDesk({ id, stage, followUp, suspicious, events }: { id: string; stage: Stage; followUp: string; suspicious: boolean; events: LeadEvent[] }) {
  const { run, busy, toast } = usePanel()
  const router = useRouter()
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState(false)
  const save = (body: Record<string, unknown>) => run('update_lead', { lead: id, ...body })
  return (
    <>
      <Section title="Cómo va">
        <div role="group" aria-label="Etapa" className="flex flex-wrap gap-2">
          {STAGE_KEYS.map((k) => <button key={k} type="button" disabled={busy !== null} aria-pressed={k === stage} className={`chip min-h-11 ${k === stage ? 'is-selected' : ''}`} onClick={() => k !== stage && save({ stage: k })}>{STAGE[k].label}</button>)}
        </div>
        <div className="max-w-60"><Input label="Recordarme el día" type="date" key={followUp} defaultValue={followUp} hint="Ese día te llega un correo en la mañana." onChange={(e) => { if (!e.target.value || e.target.value.startsWith('20')) void save({ follow_up_on: e.target.value }) }} /></div>
      </Section>
      <Section title="Notas e historial">
        <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (note.trim() && (await save({ note })).ok) setNote('') }}>
          <Area label="Nueva nota" value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
          <div><Button type="submit" loading={busy === 'update_lead'} disabled={!note.trim()}>Guardar nota</Button></div>
        </form>
        {events.length > 0 && <ol className="grid list-none gap-3 border-t border-[var(--border)] p-0 pt-4 text-sm">{events.toReversed().map((e) => <li key={e.id} className="grid gap-0.5"><span className="text-[var(--fg-muted)]"><When at={e.created_at} time /></span><span className={`whitespace-pre-line ${e.kind === 'note' ? '' : 'text-[var(--fg-muted)]'}`}>{e.body}</span></li>)}</ol>}
      </Section>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => save({ suspicious: !suspicious })}>{suspicious ? 'No es publicidad' : 'Marcar como publicidad'}</Button>
        {asking ? (
          <><span className="text-sm">Se borran también sus notas.</span>
            <Button variant="danger" size="sm" loading={busy === 'delete_lead'} onClick={async () => { if ((await run('delete_lead', { lead: id })).ok) router.push('/shop/manage/inmobiliaria') }}>Borrar contacto</Button>
            <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>Cancelar</Button></>
        ) : <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>Borrar contacto</Button>}
      </div>
      {toast}
    </>
  )
}
