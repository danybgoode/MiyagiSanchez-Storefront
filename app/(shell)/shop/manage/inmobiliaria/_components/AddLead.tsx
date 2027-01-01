'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Area, Grid, Input, Pick } from './fields'
import { usePanel } from './usePanel'

/** Somebody who called or wrote on WhatsApp belongs in the same list as the ones who used the form. */
export default function AddLead({ properties }: { properties: ReadonlyArray<readonly [string, string]> }) {
  const { run, busy, toast } = usePanel()
  const [open, setOpen] = useState(false)
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const r = await run('add_lead', Object.fromEntries(new FormData(e.currentTarget)))
    if (r.ok) setOpen(false)
  }
  if (!open) return <><Button onClick={() => setOpen(true)}>Agregar contacto</Button>{toast}</>
  return (
    <form onSubmit={submit} className="card-panel grid w-full gap-4 p-4 sm:w-[30rem]">
      <Grid>
        <Input label="Nombre" name="name" required maxLength={120} autoFocus wide />
        <Input label="Teléfono" name="phone" type="tel" />
        <Input label="Correo" name="email" type="email" />
        <Pick label="Cómo te encontró" name="source" options={[['whatsapp', 'WhatsApp'], ['portal', 'Otro portal'], ['manual', 'Otro']]} />
        <Pick label="Propiedad que busca" name="property" empty="Ninguna en especial" options={properties} />
        <Area label="Qué busca" name="message" rows={2} />
      </Grid>
      <div className="flex gap-2"><Button variant="primary" type="submit" loading={busy === 'add_lead'}>Guardar contacto</Button><Button variant="ghost" type="button" onClick={() => setOpen(false)}>Cancelar</Button></div>
      {toast}
    </form>
  )
}
