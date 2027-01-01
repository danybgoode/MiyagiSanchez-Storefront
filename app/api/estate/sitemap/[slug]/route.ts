import { PAGES, estateHref, type Page } from '@/lib/estate/address'
import { getPublicEstate } from '@/lib/estate/store'

export const dynamic = 'force-dynamic'
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** Her site's own map for search engines. Examples are never in it (D8). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const site = await getPublicEstate((await params).slug)
  if (!site) return new Response('Not found', { status: 404 })
  const url = (es: string, en: string | null, when?: string | null) => [es, en].filter((x): x is string => x !== null).map((here) =>
    `<url><loc>${esc(site.origin + here)}</loc>${when ? `<lastmod>${when.slice(0, 10)}</lastmod>` : ''}${en !== null ? `<xhtml:link rel="alternate" hreflang="es-MX" href="${esc(site.origin + es)}"/><xhtml:link rel="alternate" hreflang="en" href="${esc(site.origin + en)}"/>` : ''}</url>`).join('')
  const pages = (Object.keys(PAGES) as Page[]).filter((p) => p !== 'thanks' && (p !== 'articles' || site.articles.es.length > 0))
  const body = [
    ...pages.map((p) => url(estateHref('es', p), estateHref('en', p))),
    ...site.properties.es.filter((p) => !p.is_example).map((p) => url(estateHref('es', 'properties', p.slug), estateHref('en', 'properties', p.slug), p.updated_at)),
    ...site.articles.es.map((a) => url(estateHref('es', 'articles', a.slug), site.articles.en.some((x) => x.slug === a.slug) ? estateHref('en', 'articles', a.slug) : null, a.published_at)),
  ].join('')
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${site.settings.indexable ? body : ''}</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=600' } })
}
