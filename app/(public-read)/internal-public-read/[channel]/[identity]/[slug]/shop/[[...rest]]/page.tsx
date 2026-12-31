import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import {
  ShopPage,
  generateShopMetadata,
  type ShopRequestContext,
} from '@/app/(shell)/s/[slug]/ShopRenderer'
import { ShopAcercaPage, generateShopAcercaMetadata } from '@/app/(shell)/s/[slug]/acerca/page'
import { ShopFaqPage, generateShopFaqMetadata } from '@/app/(shell)/s/[slug]/faq/page'
import { ShopPoliticasPage, generateShopPoliciesMetadata } from '@/app/(shell)/s/[slug]/politicas/page'
import { resolveShopPresentation } from '@/lib/shop-presentation/context'
import { navSections } from '@/lib/shop-presentation/sections'
import CollectionsIndexBody from '@/app/(shell)/_shop-sections/CollectionsIndexBody'
import ShopIndexBody from '@/app/(shell)/_shop-sections/ShopIndexBody'
import CatalogBody, { catalogFor, catalogMetadata } from '@/app/(shell)/_shop-sections/CatalogBody'
import DesignBody, { designMetadata } from '@/app/(shell)/_bonetera/DesignBody'
import PackBody, { packMetadata } from '@/app/(shell)/_packs/PackBody'
import EmbedShopPage, { generateMetadata as generateEmbedMetadata } from '@/app/(shell)/embed/s/[slug]/page'
import { OWN_ADDRESS_TAILS } from '@/lib/public-read-routing'
import { isPublicReadChannel, type PublicReadChannel } from '@/lib/public-read'

// D19: Next requires a literal. Story 2.3 proves this equals CACHE.SHOP.
export const revalidate = 120

// Next 16 only creates runtime ISR entries for an unbounded dynamic route when
// generateStaticParams returns an empty population (or force-static is set).
export function generateStaticParams() {
  return []
}

/**
 * The Living Shop sections, rendered here through the request-neutral `context.ts` rather than by importing the
 * `/mx/s/[slug]/<section>` route files: those read the visitor's language cookie (2026-11-13), and anything this cached
 * route imports must not (`lib/revalidate-truth.ts`). Same bodies, same nav gate, same metadata as those routes.
 */
type SectionKey = 'collections' | 'shop'

const mxShopContext = (slug: string) => resolveShopPresentation(slug, { marketBasePath: '/mx', market: 'mx' })
/** The same shop on its own address, as `request-context.ts` builds it, minus the visitor. Middleware chose the slug. */
const ownShopContext = (slug: string) => resolveShopPresentation(slug, { ownedShopSlug: slug })
const contextFor = (channel: PublicReadChannel, slug: string) => (channel === 'subdomain' ? ownShopContext(slug) : mxShopContext(slug))
const hasPage = (channel: PublicReadChannel, rest: string[]) =>
  rest.length === 0 || channel === 'marketplace' || (channel === 'subdomain' && rest.length === 1 && OWN_ADDRESS_TAILS.has(rest[0]))

async function sectionMetadata(channel: PublicReadChannel, slug: string): Promise<Metadata> {
  const ctx = await contextFor(channel, slug)
  return ctx ? { title: ctx.shop.name } : { title: 'Página no encontrada' }
}

async function sectionPage(channel: PublicReadChannel, slug: string, key: SectionKey) {
  const ctx = await contextFor(channel, slug)
  if (!ctx) notFound()
  if (!navSections(ctx.sections, ctx.availability).includes(key)) notFound()
  if (key === 'collections') return <CollectionsIndexBody ctx={ctx} />
  return <ShopIndexBody ctx={ctx} />
}

async function catalogMetadataFor(channel: PublicReadChannel, slug: string): Promise<Metadata> {
  const ctx = await contextFor(channel, slug)
  return catalogMetadata(ctx, ctx ? await catalogFor(ctx) : null)
}

async function catalogPage(channel: PublicReadChannel, slug: string) {
  const ctx = await contextFor(channel, slug)
  if (!ctx) notFound()
  return <CatalogBody ctx={ctx} />
}

type Props = {
  params: Promise<{
    channel: string
    identity: string
    slug: string
    rest?: string[]
  }>
}

function renderContext(channel: PublicReadChannel, identity: string): ShopRequestContext {
  return { channel, domain: channel === 'subdomain' ? identity : null }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { channel, identity, slug, rest = [] } = await params
  if (!isPublicReadChannel(channel)) return { title: 'Página no encontrada' }
  const routeParams = Promise.resolve({ slug })

  if (channel === 'embed') {
    if (rest.length) return { title: 'Página no encontrada' }
    return generateEmbedMetadata({ params: routeParams })
  }
  if (!hasPage(channel, rest)) return { title: 'Página no encontrada' }

  if (rest.length === 0) {
    return generateShopMetadata({
      params: routeParams,
      market: channel === 'marketplace' ? 'mx' : undefined,
      marketBasePath: channel === 'marketplace' ? '/mx' : '',
      requestContext: renderContext(channel, identity),
    })
  }

  switch (rest[0]) {
    case 'acerca': return generateShopAcercaMetadata({ params: routeParams, market: 'mx', marketBasePath: '/mx' })
    case 'colecciones': return sectionMetadata(channel, slug)
    case 'disena': return designMetadata(await contextFor(channel, slug))
    case 'paquetes': return packMetadata(await contextFor(channel, slug))
    case 'faq': return generateShopFaqMetadata({ params: routeParams, market: 'mx', marketBasePath: '/mx' })
    case 'politicas': return generateShopPoliciesMetadata({ params: routeParams, market: 'mx', marketBasePath: '/mx' })
    case 'tienda': return sectionMetadata(channel, slug)
    case 'catalogo': return catalogMetadataFor(channel, slug)
    default: return { title: 'Página no encontrada' }
  }
}

export default async function PublicShopPage({ params }: Props) {
  const { channel, identity, slug, rest = [] } = await params
  if (!isPublicReadChannel(channel)) notFound()
  const routeParams = Promise.resolve({ slug })

  if (channel === 'embed') {
    if (rest.length) notFound()
    return EmbedShopPage({ params: routeParams, searchParams: Promise.resolve({}) })
  }
  if (!hasPage(channel, rest)) notFound()

  if (rest.length === 0) {
    return ShopPage({
      params: routeParams,
      market: channel === 'marketplace' ? 'mx' : undefined,
      marketBasePath: channel === 'marketplace' ? '/mx' : '',
      requestContext: renderContext(channel, identity),
    })
  }

  switch (rest[0]) {
    case 'acerca': return ShopAcercaPage({ params: routeParams, market: 'mx', marketBasePath: '/mx' })
    case 'colecciones': return sectionPage(channel, slug, 'collections')
    case 'disena': return <DesignBody ctx={await contextFor(channel, slug)} />
    case 'paquetes': return <PackBody ctx={await contextFor(channel, slug)} />
    case 'faq': return ShopFaqPage({ params: routeParams, market: 'mx', marketBasePath: '/mx' })
    case 'politicas': return ShopPoliticasPage({ params: routeParams, market: 'mx', marketBasePath: '/mx' })
    case 'tienda': return sectionPage(channel, slug, 'shop')
    case 'catalogo': return catalogPage(channel, slug)
    default: notFound()
  }
}
