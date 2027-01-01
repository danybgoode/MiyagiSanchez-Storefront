import Link from 'next/link'
import SellerPageHeader from '@/components/seller/SellerPageHeader'
import { Banner } from '@/components/feedback/Banner'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { mexicoToday } from '@/lib/estate/lead'
import { STAGE_KEYS, has, STAGES } from '@/lib/estate/catalog'
import { listLeads, listProperties } from '@/lib/estate/store'
import { requireEstate } from './_components/server'
import { SOURCE, STAGE } from './_components/labels'
import AddLead from './_components/AddLead'
import When from './_components/When'

export const metadata = { title: { absolute: 'Contactos — Tu inmobiliaria' } }
export const dynamic = 'force-dynamic'

/** Where every enquiry lands. Whoever is waiting for an answer, or was promised one today, comes first. */
export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ etapa?: string }> }) {
  const { site } = await requireEstate()
  const wanted = (await searchParams).etapa, stage = has(STAGES, wanted) ? wanted : null
  const [all, properties] = await Promise.all([listLeads(site, { limit: 500 }), listProperties(site)])
  const today = mexicoToday(new Date().getTime())
  const due = (l: (typeof all)[number]) => !!l.follow_up_on && l.follow_up_on <= today && l.stage !== 'won' && l.stage !== 'lost'
  const real = all.filter((l) => !l.suspicious), odd = all.filter((l) => l.suspicious)
  const shown = real.filter((l) => !stage || l.stage === stage).toSorted((a, b) => Number(due(b)) - Number(due(a)) || Number(b.stage === 'new') - Number(a.stage === 'new'))
  const count = (k: string) => real.filter((l) => l.stage === k).length
  const row = (l: (typeof all)[number]) => (
    <li key={l.id}>
      <Link href={`/shop/manage/inmobiliaria/contactos/${l.id}`} className="card-tile flex flex-wrap items-center gap-x-4 gap-y-1 p-4 no-underline">
        <span className="min-w-0 flex-1 basis-60">
          <strong className="block truncate">{l.name}</strong>
          <span className="block truncate text-sm text-[var(--fg-muted)]">{l.property ? l.property.title : l.message ?? l.phone ?? l.email}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2 text-sm text-[var(--fg-muted)]">
          {due(l) && <StatusBadge token="danger">Te toca hoy</StatusBadge>}
          <StatusBadge token={STAGE[l.stage].token}>{STAGE[l.stage].label}</StatusBadge>
          <span>{SOURCE[l.source]?.label}</span>
          <When at={l.created_at} />
        </span>
      </Link>
    </li>
  )
  return (
    <div>
      <SellerPageHeader title="Contactos" meta={<p className="text-sm text-[var(--fg-muted)]">Las personas que te buscan desde tu sitio y desde Mercado Libre, y las que agregues tú.</p>} actions={<AddLead properties={properties.map((p) => [p.id, `${p.ref} · ${p.data.title.es}`] as const)} />} />
      {!site.settings.phone && !site.settings.whatsapp && <div className="mb-4"><Banner variant="warning"><span>Tu sitio todavía no muestra teléfono ni WhatsApp.</span>{' '}<Link href="/shop/manage/inmobiliaria/sitio">Agregar teléfono</Link></Banner></div>}
      {real.length > 0 && (
        <nav aria-label="Etapas" className="chip-rail mb-4 flex gap-2 overflow-x-auto">
          <Link href="/shop/manage/inmobiliaria" className={`chip ${stage ? '' : 'is-selected'}`}>Todos<span className="chip-count">{real.length}</span></Link>
          {STAGE_KEYS.map((k) => <Link key={k} href={`/shop/manage/inmobiliaria?etapa=${k}`} className={`chip ${stage === k ? 'is-selected' : ''}`}>{STAGE[k].label}<span className="chip-count">{count(k)}</span></Link>)}
        </nav>
      )}
      {shown.length > 0 ? <ul className="grid list-none gap-2 p-0">{shown.map(row)}</ul>
        : <div className="card-panel p-6 text-sm text-[var(--fg-muted)]">{real.length ? 'No hay contactos en esta etapa.' : 'Cuando alguien pida informes, aparece aquí y te avisamos por correo.'}</div>}
      {odd.length > 0 && !stage && <details className="mt-8"><summary className="cursor-pointer py-2 text-sm text-[var(--fg-muted)]">Parecen publicidad ({odd.length})</summary><ul className="mt-2 grid list-none gap-2 p-0">{odd.map(row)}</ul></details>}
    </div>
  )
}
