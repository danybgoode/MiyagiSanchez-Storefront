'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/feedback/Banner'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { Status } from '@/lib/estate/catalog'
import type { ChannelState, Photo, PropertyData } from '@/lib/estate/property'
import { Area, Check, Grid, Input, Pick, Section } from '../../_components/fields'
import { STATUS } from '../../_components/labels'
import { usePanel } from '../../_components/usePanel'
import MapPicker from './MapPicker'
import Photos from './Photos'
import Share from './Share'

type Words = ReadonlyArray<readonly [string, string]>
interface Props {
  property: { id: string; ref: number; status: Status; example: boolean; featured: boolean; photos: Photo[]; ml: ChannelState | null } | null
  data: PropertyData; missing: string[]; url: string | null
  areas: Array<{ key: string; name: string; lat: number | null; lng: number | null }>
  kinds: Array<{ key: string; name: string; rooms: boolean; built: boolean; land: boolean }>
  words: { amenities: Words; ownership: Words; furnished: Words }
}
const NEXT: Partial<Record<Status, Array<{ to: Status; label: string }>>> = {
  published: [{ to: 'reserved', label: 'Marcar como apartada' }, { to: 'sold', label: 'Marcar como vendida' }, { to: 'draft', label: 'Quitar del sitio' }],
  reserved: [{ to: 'published', label: 'Volver a ponerla en venta' }, { to: 'sold', label: 'Marcar como vendida' }],
  sold: [{ to: 'published', label: 'Volver a ponerla en venta' }, { to: 'archived', label: 'Archivar' }],
  draft: [{ to: 'archived', label: 'Archivar' }],
  archived: [{ to: 'draft', label: 'Recuperar como borrador' }],
}

export default function Editor({ property, data: d, missing, url, areas, kinds, words }: Props) {
  const { run, busy, toast } = usePanel()
  const router = useRouter()
  const form = useRef<HTMLFormElement>(null)
  const [kindKey, setKind] = useState<string>(d.kind ?? '')
  const [area, setArea] = useState(d.zone ?? (areas.length === 1 ? areas[0].key : ''))
  const [presale, setPresale] = useState(d.delivery === 'presale')
  const [dirty, setDirty] = useState(false)
  const kind = kinds.find((k) => k.key === kindKey), at = areas.find((a) => a.key === area)
  const n = (v: number | null) => v ?? ''

  async function save(quiet = false): Promise<boolean> {
    const f = new FormData(form.current!)
    const body: Record<string, unknown> = Object.fromEntries([...f].filter(([k]) => k !== 'amenities'))
    for (const k of ['show_exact', 'owner_permission', 'featured']) body[k] = f.get(k) === 'on'
    body.amenities = f.getAll('amenities')
    const r = await run('save_property', { ...body, property: property?.id ?? '' }, { quiet })
    if (!r.ok) return false
    setDirty(false)
    if (!property) router.replace(`/shop/manage/inmobiliaria/propiedades/${(r.data as { id: string }).id}`)
    return true
  }
  async function move(to: Status) {
    if (dirty && !(await save(true))) return
    await run('set_property_status', { property: property!.id, status: to })
  }

  return (
    <>
      {property && (
        <div className="card-panel grid gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2 text-sm"><StatusBadge token={STATUS[property.status].token}>{STATUS[property.status].label}</StatusBadge>{property.example && <StatusBadge token="neutral">Ejemplo</StatusBadge>}<span className="text-[var(--fg-muted)]"><span>Número</span> {property.ref}</span>{url && <a href={url} target="_blank" rel="noopener noreferrer">Ver en mi sitio</a>}</div>
          {property.status === 'draft' && missing.length > 0 && <div className="text-sm"><p className="font-medium">Para publicarla falta:</p><ul className="mt-1 list-disc pl-5 text-[var(--fg-muted)]">{missing.map((m) => <li key={m}>{m}</li>)}</ul></div>}
          <div className="flex flex-wrap gap-2">
            {property.status === 'draft' && <Button variant="primary" loading={busy === 'set_property_status'} onClick={() => move('published')}>Publicar en mi sitio</Button>}
            {NEXT[property.status]?.map((s) => <Button key={s.to} size="sm" disabled={busy !== null} onClick={() => move(s.to)}>{s.label}</Button>)}
          </div>
        </div>
      )}
      {property ? <Photos id={property.id} photos={property.photos} run={run} busy={busy} /> : <Banner variant="info">Guarda primero los datos. Después subes las fotos.</Banner>}
      <form ref={form} className="grid gap-5" onChange={() => setDirty(true)} onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Section title="Lo principal">
          <Grid>
            <Pick label="Tipo" name="kind" empty="Elige" value={kindKey} onChange={(e) => setKind(e.target.value)} options={kinds.map((k) => [k.key, k.name] as const)} />
            <Pick label="Zona" name="zone" empty="Elige" value={area} onChange={(e) => setArea(e.target.value)} options={areas.map((a) => [a.key, a.name] as const)} />
            <Input label="Título" name="title_es" defaultValue={d.title.es} maxLength={90} placeholder="Casa con jardín a dos calles del mar" wide />
            <Input label="Precio en pesos" name="price_mxn" inputMode="numeric" defaultValue={n(d.price_mxn)} placeholder="6500000" />
            <Input label="Precio en dólares (opcional)" name="price_usd" inputMode="numeric" defaultValue={n(d.price_usd)} hint="Se muestra como referencia. La ley pide el precio en pesos." />
            <Area label="Descripción" name="description_es" defaultValue={d.description.es} rows={7} placeholder="Qué la hace especial, cómo es la casa y qué hay cerca." />
          </Grid>
        </Section>
        <Section title="Medidas y espacios">
          <Grid>
            {kind?.built !== false && <Input label="Metros construidos" name="built_m2" inputMode="decimal" defaultValue={n(d.built_m2)} />}
            {kind?.land !== false && <Input label="Metros de terreno" name="land_m2" inputMode="decimal" defaultValue={n(d.land_m2)} />}
            {kind?.rooms !== false && <Input label="Recámaras" name="bedrooms" type="number" min={0} defaultValue={n(d.bedrooms)} />}
            {kind?.built !== false && <><Input label="Baños completos" name="bathrooms" type="number" min={0} defaultValue={n(d.bathrooms)} /><Input label="Medios baños" name="half_bathrooms" type="number" min={0} defaultValue={n(d.half_bathrooms)} /><Input label="Estacionamientos" name="parking" type="number" min={0} defaultValue={n(d.parking)} /><Input label="Piso" name="floor" type="number" min={0} defaultValue={n(d.floor)} /><Input label="Año de construcción" name="year" type="number" defaultValue={n(d.year)} /></>}
            <Input label="Mantenimiento al mes, en pesos" name="maintenance_mxn" inputMode="numeric" defaultValue={n(d.maintenance_mxn)} />
            {kind?.rooms !== false && <Pick label="Muebles" name="furnished" empty="Sin decir" defaultValue={d.furnished ?? ''} options={words.furnished} />}
          </Grid>
          <fieldset><legend className="text-sm font-medium">Qué tiene</legend><div className="mt-2 grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">{words.amenities.map(([k, name]) => <Check key={k} label={name} name="amenities" value={k} defaultChecked={(d.amenities as string[]).includes(k)} />)}</div></fieldset>
        </Section>
        <Section title="Dónde está">
          <Grid><Input label="Colonia o desarrollo" name="neighborhood" defaultValue={d.neighborhood} maxLength={80} /><Input label="Dirección completa" name="address" defaultValue={d.address} hint="Privada: solo tú la ves." /></Grid>
          <MapPicker key={area} lat={d.lat} lng={d.lng} center={at?.lat && at.lng ? { lat: at.lat, lng: at.lng } : null} onMove={() => setDirty(true)} />
          <Check label="Mostrar el punto exacto. Si no, tu sitio y los portales enseñan una zona aproximada." name="show_exact" defaultChecked={d.show_exact} />
        </Section>
        <Section title="Venta y entrega">
          <Grid>
            <Pick label="Forma de propiedad" name="ownership" empty="Elige" defaultValue={d.ownership ?? ''} options={words.ownership} hint="Un terreno ejidal no se puede publicar." />
            <Pick label="Entrega" name="delivery" empty="Sin decir" defaultValue={d.delivery ?? ''} onChange={(e) => setPresale(e.target.value === 'presale')} options={[['ready', 'Lista para entregar'], ['presale', 'Preventa']]} />
            {presale && <Input label="Fecha de entrega" name="delivery_date" type="month" defaultValue={d.delivery_date} />}
            <Input label="Video de YouTube" name="video_url" type="url" defaultValue={d.video_url} />
            <Input label="Recorrido 360 de Matterport" name="tour_url" type="url" defaultValue={d.tour_url} />
          </Grid>
          <Check label="Tengo el permiso por escrito del dueño para anunciarla." name="owner_permission" defaultChecked={d.owner_permission} />
        </Section>
        <Section title="En inglés" lead="Si lo dejas vacío, el sitio en inglés muestra tu texto en español. Claude lo puede traducir por ti.">
          <Grid><Input label="Título en inglés" name="title_en" defaultValue={d.title.en} maxLength={90} wide /><Area label="Descripción en inglés" name="description_en" defaultValue={d.description.en} rows={5} /></Grid>
        </Section>
        <Section title="Solo para ti">
          <Area label="Notas privadas" name="notes" defaultValue={d.notes} rows={3} placeholder="Datos del dueño, comisión acordada, dónde están las llaves." />
          <Check label="Ponerla primero en mi sitio." name="featured" defaultChecked={property?.featured} />
        </Section>
        <div className="sticky bottom-20 z-10 flex md:bottom-4"><Button variant="primary" size="lg" type="submit" loading={busy === 'save_property'}>{property ? 'Guardar cambios' : 'Guardar y subir fotos'}</Button></div>
      </form>
      {property && !property.example && <Share id={property.id} published={property.status === 'published'} ml={property.ml} run={run} busy={busy} />}
      {toast}
    </>
  )
}
