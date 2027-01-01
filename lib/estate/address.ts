/**
 * Every public address of a real estate site, in both languages (D4). One table: the middleware's renderer, the links, the
 * `hreflang` pairs and the sitemap all read it, so a page cannot exist in one and be missing from another.
 */
import type { Lang } from './catalog'

export const PAGES = {
  home: { es: '', en: '' },
  properties: { es: 'propiedades', en: 'properties' },
  about: { es: 'nosotros', en: 'about' },
  buying: { es: 'comprar', en: 'buying' },
  articles: { es: 'articulos', en: 'articles' },
  contact: { es: 'contacto', en: 'contact' },
  privacy: { es: 'privacidad', en: 'privacy' },
  thanks: { es: 'gracias', en: 'thanks' },
} as const
export type Page = keyof typeof PAGES
export type Place = { page: Page; slug?: string }

/** Pages with something under them: a property, an article. */
const DEEP: readonly Page[] = ['properties', 'articles']

export function estateHref(lang: Lang, page: Page, slug?: string): string {
  const parts = [lang === 'en' ? 'en' : '', PAGES[page][lang], slug ?? ''].filter(Boolean)
  return `/${parts.join('/')}`
}

/** `/en/properties/x` → its language, page and slug. Null is a page that does not exist. */
export function readAddress(pathname: string): { lang: Lang; rest: string[] } {
  const parts = pathname.split('/').filter(Boolean)
  return parts[0] === 'en' ? { lang: 'en', rest: parts.slice(1) } : { lang: 'es', rest: parts }
}

export function placeFor(lang: Lang, rest: readonly string[]): Place | null {
  if (rest.length === 0) return { page: 'home' }
  const page = (Object.keys(PAGES) as Page[]).find((p) => p !== 'home' && PAGES[p][lang] === rest[0])
  if (!page || rest.length > 2) return null
  if (rest.length === 1) return { page }
  return DEEP.includes(page) && /^[a-z0-9-]{1,90}$/.test(rest[1]) ? { page, slug: rest[1] } : null
}

/** Where the saved pages live. Reached only through the middleware's rewrite; asked for directly it is a 404. */
export const ESTATE_PREFIX = '/internal-estate'
export const isEstateInternalPath = (p: string): boolean => p === ESTATE_PREFIX || p.startsWith(`${ESTATE_PREFIX}/`)
/** `/en/properties/x` on her address → the one route that renders it. An unknown page goes there too, and is her 404. */
export function estatePath(shopSlug: string, pathname: string): string {
  const { lang, rest } = readAddress(pathname)
  return [ESTATE_PREFIX, shopSlug, lang, ...rest].join('/')
}

/** What her own host answers. Anything unlisted is one of her pages, or her 404: never a page of the marketplace. */
export function estateHostRoute(pathname: string): 'page' | 'panel' | 'sitemap' | 'robots' | 'api' {
  if (pathname === '/sitemap.xml') return 'sitemap'
  if (pathname === '/robots.txt') return 'robots'
  if (pathname === '/panel' || pathname === '/shop' || pathname.startsWith('/shop/') || pathname.startsWith('/sign-in')) return 'panel'
  return pathname.startsWith('/api/estate/') || pathname === '/api/img' ? 'api' : 'page'
}
