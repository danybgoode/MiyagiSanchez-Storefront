import Link from 'next/link'
import SellerPageHeader from '@/components/seller/SellerPageHeader'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { listArticles } from '@/lib/estate/store'
import { requireEstate } from '../_components/server'

export const metadata = { title: { absolute: 'Artículos — Tu inmobiliaria' } }
export const dynamic = 'force-dynamic'

export default async function ArticlesPage() {
  const { site } = await requireEstate('/articulos')
  const rows = await listArticles(site)
  return (
    <div>
      <SellerPageHeader title="Artículos" meta={<p className="text-sm text-[var(--fg-muted)]">Lo que escribes sobre tus zonas ayuda a que te encuentren en Google.</p>} actions={<Link href="/shop/manage/inmobiliaria/articulos/nuevo" className="btn btn-primary">Escribir artículo</Link>} />
      {rows.length === 0 && <div className="card-panel p-6 text-sm text-[var(--fg-muted)]">Todavía no hay artículos. Mientras tanto, tu sitio no muestra esta sección.</div>}
      <ul className="grid list-none gap-2 p-0">{rows.map((a) => <li key={a.id}><Link href={`/shop/manage/inmobiliaria/articulos/${a.id}`} className="card-tile flex items-center justify-between gap-3 p-4 no-underline"><strong className="min-w-0 truncate">{a.data.es.title}</strong><StatusBadge token={a.published ? 'success' : 'neutral'}>{a.published ? 'Publicado' : 'Borrador'}</StatusBadge></Link></li>)}</ul>
    </div>
  )
}
