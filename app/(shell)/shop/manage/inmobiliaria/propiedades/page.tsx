import Link from 'next/link'
import SellerPageHeader from '@/components/seller/SellerPageHeader'
import { Banner } from '@/components/feedback/Banner'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { missingToPublish, pesos } from '@/lib/estate/property'
import { listLeads, listProperties } from '@/lib/estate/store'
import { requireEstate } from '../_components/server'
import { STATUS } from '../_components/labels'
import Thumb from '../_components/Thumb'

export const metadata = { title: { absolute: 'Propiedades — Tu inmobiliaria' } }
export const dynamic = 'force-dynamic'

export default async function PropertiesPage() {
  const { site } = await requireEstate('/propiedades')
  const [rows, leads] = await Promise.all([listProperties(site), listLeads(site, { limit: 500 })])
  const area = (key: string | null) => site.settings.areas.find((a) => a.key === key)?.name
  const order = { published: 0, reserved: 1, draft: 2, sold: 3, archived: 4 }
  return (
    <div>
      <SellerPageHeader title="Propiedades" actions={<Link href="/shop/manage/inmobiliaria/propiedades/nueva" className="btn btn-primary">Agregar propiedad</Link>} />
      {rows.some((r) => r.is_example) && <div className="mb-4"><Banner variant="info">Las propiedades de ejemplo se ven en tu sitio solo mientras no publiques una tuya.</Banner></div>}
      {rows.length === 0 && <div className="card-panel p-6 text-sm text-[var(--fg-muted)]">Agrega tu primera propiedad. Se guarda como borrador hasta que tú la publiques.</div>}
      <ul className="grid list-none gap-2 p-0">
        {rows.toSorted((a, b) => order[a.status] - order[b.status]).map((r) => {
          const missing = r.status === 'draft' ? missingToPublish(r.data, r.photos).length : 0, asked = leads.filter((l) => l.property_id === r.id).length
          return (
            <li key={r.id}>
              <Link href={`/shop/manage/inmobiliaria/propiedades/${r.id}`} className="card-tile flex items-center gap-4 p-3 no-underline">
                <Thumb url={r.photos[0]?.url} />
                <span className="grid min-w-0 flex-1 gap-1">
                  <strong className="truncate">{r.data.title.es || 'Sin título'}</strong>
                  <span className="truncate text-sm text-[var(--fg-muted)]">{[r.ref, area(r.data.zone), r.data.price_mxn && `${pesos(r.data.price_mxn)} MXN`].filter(Boolean).join(' · ')}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-[var(--fg-muted)]">
                    <StatusBadge token={STATUS[r.status].token}>{STATUS[r.status].label}</StatusBadge>
                    {r.is_example && <StatusBadge token="neutral">Ejemplo</StatusBadge>}
                    {r.channels.mercado_libre?.id && r.channels.mercado_libre.status !== 'closed' && <StatusBadge token={r.channels.mercado_libre.error ? 'danger' : 'promo'}>Mercado Libre</StatusBadge>}
                    {missing > 0 && <span><span>Datos que faltan:</span> {missing}</span>}
                    {asked > 0 && <span><span>Contactos:</span> {asked}</span>}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
