import { getPublicEstate } from '@/lib/estate/store'

export const dynamic = 'force-dynamic'

/** While the site is not ready to be found, pages say so themselves (`noindex`): a crawler has to be able to read that. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const site = await getPublicEstate((await params).slug)
  if (!site) return new Response('Not found', { status: 404 })
  return new Response(`User-Agent: *\nAllow: /api/img\nAllow: /api/estate/feeds/\nDisallow: /api/\nDisallow: /subir/\n\nSitemap: ${site.origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=600' } })
}
