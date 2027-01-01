'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import CopyButton from '../_components/CopyButton'
import { usePanel } from '../_components/usePanel'

export function FeedLink({ url }: { url: string }) {
  return <div className="flex flex-wrap items-center gap-2"><input className="input min-w-0 flex-1 basis-60" readOnly value={url} aria-label="Enlace" onFocus={(e) => e.target.select()} /><CopyButton text={url} label="Copiar enlace" /></div>
}
export function NewLinks() {
  const { run, busy, toast } = usePanel()
  const [sure, setSure] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--fg-muted)]">
      {sure ? <><span>Los portales dejarán de leer los enlaces de antes hasta que les des los nuevos.</span><Button variant="danger" size="sm" loading={busy === 'new_feed_link'} onClick={async () => { await run('new_feed_link'); setSure(false) }}>Cambiar enlaces</Button><Button variant="ghost" size="sm" onClick={() => setSure(false)}>Cancelar</Button></>
        : <Button variant="ghost" size="sm" onClick={() => setSure(true)}>Cambiar los enlaces</Button>}
      {toast}
    </div>
  )
}
