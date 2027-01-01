'use client'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { KINDS, KIND_KEYS, has, type Lang } from '@/lib/estate/catalog'
import { estateHref } from '@/lib/estate/address'
import { SITE_COPY } from '@/lib/estate/copy'
import { Card, type CardProperty } from './parts'

type Filters = { zone: string; kind: string; beds: string; price: string }
const NONE: Filters = { zone: '', kind: '', beds: '', price: '' }
const KEYS: Record<Lang, Record<keyof Filters, string>> = {
  es: { zone: 'zona', kind: 'tipo', beds: 'recamaras', price: 'hasta' }, en: { zone: 'area', kind: 'type', beds: 'bedrooms', price: 'up-to' },
}
const PRICES = [3, 5, 8, 12, 20, 40]

const read = (search: string, lang: Lang): Filters => {
  const q = new URLSearchParams(search), k = KEYS[lang], zone = q.get(k.zone) ?? '', kind = q.get(k.kind) ?? ''
  return { zone: /^[a-z0-9-]{1,70}$/.test(zone) ? zone : '', kind: has(KINDS, kind) ? kind : '', beds: /^[1-4]$/.test(q.get(k.beds) ?? '') ? q.get(k.beds)! : '', price: PRICES.includes(Number(q.get(k.price))) ? q.get(k.price)! : '' }
}
const onBack = (cb: () => void) => { window.addEventListener('popstate', cb); return () => window.removeEventListener('popstate', cb) }

/** The whole list is in the page; the filters only hide. They live in the address, so a filtered list can be shared. */
export default function PropertyBrowser({ items, areas, lang }: { items: CardProperty[]; areas: Array<{ key: string; name: string }>; lang: Lang }) {
  const t = SITE_COPY[lang], k = KEYS[lang]
  const search = useSyncExternalStore(onBack, () => window.location.search, () => '')
  const [chosen, setChosen] = useState<{ from: string; f: Filters } | null>(null)
  const f = chosen && chosen.from === search ? chosen.f : read(search, lang)
  const set = (patch: Partial<Filters>) => {
    const next = { ...f, ...patch }, url = new URL(window.location.href)
    for (const key of Object.keys(next) as Array<keyof Filters>) { if (next[key]) url.searchParams.set(k[key], next[key]); else url.searchParams.delete(k[key]) }
    window.history.replaceState(null, '', url)
    setChosen({ from: url.search, f: next })
  }
  const shown = useMemo(() => items.filter((p) => (!f.zone || p.area.key === f.zone) && (!f.kind || p.kind === f.kind) && (!f.beds || (p.bedrooms ?? 0) >= Number(f.beds)) && (!f.price || p.price_mxn <= Number(f.price) * 1e6)), [items, f.zone, f.kind, f.beds, f.price])
  const zones = areas.filter((a) => a.key === f.zone || items.some((p) => p.area.key === a.key)), kinds = KIND_KEYS.filter((x) => x === f.kind || items.some((p) => p.kind === x))
  const select = (name: keyof Filters, label: string, any: string, options: Array<[string, string]>) => (
    <label className="es-filter"><span>{label}</span>
      <select value={f[name]} onChange={(e) => set({ [name]: e.target.value })}><option value="">{any}</option>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>
    </label>
  )
  return (
    <>
      <div className="es-filters">
        {select('zone', t.list.zone, t.list.anyZone, zones.map((a) => [a.key, a.name]))}
        {select('kind', t.list.kind, t.list.anyKind, kinds.map((x) => [x, KINDS[x].many[lang]]))}
        {select('beds', t.list.beds, t.list.any, [1, 2, 3, 4].map((n) => [String(n), `${n} ${t.list.orMore}`]))}
        {select('price', t.list.price, t.list.any, PRICES.map((n) => [String(n), `${t.list.upTo} $${n} ${t.list.million}`]))}
      </div>
      <p className="es-count" aria-live="polite">{t.list.count(shown.length)}{Object.values(f).some(Boolean) && <button type="button" className="es-link" onClick={() => set(NONE)}>{t.list.clear}</button>}</p>
      {shown.length > 0 ? <div className="es-grid">{shown.map((p, i) => <Card key={p.id} p={p} lang={lang} t={t} eager={i < 2} />)}</div> : (
        <div className="es-empty"><h2>{t.list.none}</h2><p>{t.list.noneLead}</p><a className="es-btn" href={estateHref(lang, 'contact')}>{t.home.ask}</a></div>
      )}
    </>
  )
}
