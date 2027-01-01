'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import type { ChannelState } from '@/lib/estate/property'
import { adState } from '@/lib/estate/ml-state'
import { Input } from '../../_components/fields'
import type { Kit } from '@/lib/estate/portals'
import { Section } from '../../_components/fields'
import CopyButton from '../../_components/CopyButton'
import type { usePanel } from '../../_components/usePanel'

const TEXTS = [{ key: 'facebook', label: 'Facebook' }, { key: 'instagram', label: 'Instagram' }, { key: 'whatsapp', label: 'WhatsApp' }, { key: 'english', label: 'En inglés' }] as const

export default function Share({ id, published, ml, run, busy }: { id: string; published: boolean; ml: ChannelState | null } & Pick<ReturnType<typeof usePanel>, 'run' | 'busy'>) {
  const [kit, setKit] = useState<Kit | null>(null)
  const state = adState(ml), live = state === 'live'
  const [ad, setAd] = useState('')
  const block = (label: string, text: string) => (
    <div key={label} className="grid gap-2"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-medium">{label}</h3><CopyButton text={text} /></div><p className="max-h-48 overflow-auto whitespace-pre-wrap rounded-[var(--r-sm)] bg-[var(--surface-muted)] p-3 text-sm">{text}</p></div>
  )
  return (
    <Section title="Anunciarla en otros lugares" lead={published || state !== 'none' ? undefined : 'Publícala primero en tu sitio.'}>
      {(published || state !== 'none') && <>
        {state === 'unknown' ? (
          <div className="grid gap-3 rounded-[var(--r-sm)] bg-[var(--surface-muted)] p-3">
            <p className="text-sm">Mercado Libre no confirmó si el anuncio se publicó. Búscalo en tus publicaciones de Mercado Libre, para no pagarlo dos veces.</p>
            <div className="flex flex-wrap items-end gap-2">
              <Input label="Si está, pega su enlace" name="ad" value={ad} onChange={(e) => setAd(e.target.value)} />
              <Button loading={busy === 'resolve_mercado_libre'} disabled={!ad.trim()} onClick={() => run('resolve_mercado_libre', { property: id, ad })}>Es este</Button>
            </div>
            <div><Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => run('resolve_mercado_libre', { property: id, not_there: true })}>Ya revisé y no está</Button></div>
          </div>
        ) : <div className="flex flex-wrap items-center gap-2">
          {published && <Button disabled={state === 'working'} loading={busy === 'publish_mercado_libre'} onClick={() => run('publish_mercado_libre', { property: id })}>{live ? 'Actualizar en Mercado Libre' : 'Publicar en Mercado Libre'}</Button>}
          {live && ml?.permalink && <a href={ml.permalink} target="_blank" rel="noopener noreferrer" className="text-sm">Ver el anuncio</a>}
          {live && <Button variant="ghost" size="sm" loading={busy === 'close_mercado_libre'} onClick={() => run('close_mercado_libre', { property: id })}>Quitar de Mercado Libre</Button>}
          {state === 'working' && <span className="text-sm">Publicando en Mercado Libre…</span>}
        </div>}
        {state !== 'unknown' && ml?.error && <p className="text-sm text-[var(--danger)]">{ml.error}</p>}
        {!published ? null : !kit ? <div><Button variant="secondary" loading={busy === 'post_kit'} onClick={async () => { const r = await run('post_kit', { property: id }, { quiet: true }); if (r.ok) setKit(r.data as Kit) }}>Preparar textos para redes y portales</Button></div> : (
          <div className="grid gap-5">
            {TEXTS.map((t) => block(t.label, kit[t.key]))}
            <div className="grid gap-3"><h3 className="text-sm font-medium">Inmuebles24 y otros portales</h3><div className="flex flex-wrap gap-2"><CopyButton text={kit.portal.title} label="Copiar título" /><CopyButton text={kit.portal.price} label="Copiar precio" /><CopyButton text={kit.portal.description} label="Copiar descripción" /></div></div>
            <div className="grid gap-2"><h3 className="text-sm font-medium">Fotos para descargar</h3><div className="flex flex-wrap gap-2">{kit.photos.map((p, i) => <a key={p} href={p} target="_blank" rel="noopener noreferrer" className="chip">{i + 1}</a>)}</div></div>
          </div>
        )}
      </>}
    </Section>
  )
}
