import { notFound } from 'next/navigation'
import Link from 'next/link'
import { listArticles, originOf } from '@/lib/estate/store'
import { estateHref } from '@/lib/estate/address'
import { requireEstate } from '../../_components/server'
import ArticleEditor from './ArticleEditor'

export const metadata = { title: { absolute: 'Artículo — Tu inmobiliaria' } }
export const dynamic = 'force-dynamic'

export default async function ArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { site } = await requireEstate(`/articulos/${id}`)
  const row = id === 'nuevo' ? null : (await listArticles(site)).find((a) => a.id === id)
  if (row === undefined) notFound()
  return (
    <div className="grid max-w-3xl gap-5">
      <Link href="/shop/manage/inmobiliaria/articulos" className="text-sm no-underline text-[var(--fg-muted)]">← Artículos</Link>
      <h1 className="text-2xl font-bold leading-tight break-words">{row?.data.es.title ?? 'Nuevo artículo'}</h1>
      <ArticleEditor key={row?.id ?? 'nuevo'} id={row?.id ?? null} data={row?.data ?? null} published={row?.published ?? false} url={row?.published ? `${originOf(site)}${estateHref('es', 'articles', row.slug)}` : null} />
    </div>
  )
}
