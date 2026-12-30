/**
 * lib/share-metadata.ts — how a page looks when someone SHARES its link (WhatsApp, Marketplace, Facebook groups,
 * iMessage), and what search and answer engines can read about a listing. PURE: no I/O, no `next/*` runtime.
 *
 * Why this exists (organic audit, 2026-12-01): listing, shop and `/puesto` pages set their own `openGraph` object
 * with a url but no image. In Next's metadata merge a page's `openGraph` REPLACES the layout's, so the site-wide
 * image vanished and every shared link rendered as a bare text card; `twitter` was never set, so the site-wide
 * «El nuevo punto de encuentro…» text leaked onto every listing. Building both objects here, together, makes it
 * impossible to set one and forget the other.
 */

import type { Metadata } from 'next'

export const SHARE_SITE_NAME = 'Miyagi Sánchez'

/** The Puesto campaign image (four cartulinas over a market): the fallback when a page has no photo of its own. */
/** The US marketplace card (app/og/us/route.tsx): an English fallback, never Mexico's Spanish Puesto card. */
export const US_SHARE_IMAGE = { url: 'https://miyagisanchez.com/og/us', width: 1200, height: 630, alt: 'Miyagi Sánchez — Independent shops in the United States' }
export const PUESTO_SHARE_IMAGE = { url: 'https://miyagisanchez.com/og/puesto.jpg', width: 1200, height: 630, alt: 'Cartulinas de Miyagi Sánchez: vende, renta y toma pedidos desde un solo lugar' }

export type ShareImage = { url: string; width?: number; height?: number; alt?: string }

export type ShareInput = {
  title: string
  description?: string | null
  /** Absolute canonical URL of the page. */
  url: string
  /** Absolute image URLs, best first. Empty or missing → `fallback`. */
  images?: ReadonlyArray<ShareImage | null | undefined>
  fallback?: ShareImage
  type?: 'website' | 'article'
  /** The page's language for og:locale. Absent ⇒ es_MX (the default market). */
  locale?: 'es_MX' | 'en_US'
}

/** Descriptions in a share card are cut by the app anyway; keep a whole sentence without a wall. */
// 160, not 200 (us-board S1.4): a search result cuts near 160, and the meta description reuses this.
export function shareDescription(text: string | null | undefined, max = 160): string | undefined {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!flat) return undefined
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:—-]+$/, '')}…`
}

/** Only absolute http(s) URLs make a share image; a relative or data URL renders nothing in WhatsApp. */
export function isShareableImageUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^https?:\/\/\S+$/i.test(url.trim())
}

/** The `openGraph` + `twitter` pair for a page. Always carries an image: the page's own, else the fallback. */
export function shareMetadata(input: ShareInput): Pick<Metadata, 'openGraph' | 'twitter'> {
  const own = (input.images ?? []).filter((i): i is ShareImage => !!i && isShareableImageUrl(i.url))
  const images = own.length ? own.slice(0, 4) : input.fallback ? [input.fallback] : []
  const description = shareDescription(input.description)
  return {
    openGraph: {
      type: input.type ?? 'website',
      locale: input.locale ?? 'es_MX',
      siteName: SHARE_SITE_NAME,
      url: input.url,
      title: input.title,
      ...(description ? { description } : {}),
      ...(images.length ? { images } : {}),
    },
    twitter: {
      card: images.length ? 'summary_large_image' : 'summary',
      title: input.title,
      ...(description ? { description } : {}),
      ...(images.length ? { images: images.map((i) => i.url) } : {}),
    },
  }
}

/** A shop with no tagline or description still gets a sentence a search result can show. */
export function shopDescription(name: string, tagline?: string | null, description?: string | null, language: 'es' | 'en' = 'es'): string {
  const fallback = language === 'en' ? `Shop ${name} on Miyagi Sánchez, straight from the maker.` : `Compra en ${name}, en Miyagi Sánchez: paga con tarjeta, transferencia o efectivo.`
  return shareDescription(tagline) ?? shareDescription(description) ?? fallback
}

/**
 * A shop with nothing on sale yet stays out of search results (the sitemap already leaves it out). Its page still opens
 * for whoever has the link. Only a COMPLETE read that found nothing counts: a failed read must never drop a real shop
 * out of Google.
 */
export function emptyShopRobots(read: { listings: ReadonlyArray<unknown>; complete: boolean }): Pick<Metadata, 'robots'> {
  return read.complete && read.listings.length === 0 ? { robots: { index: false, follow: true } } : {}
}

export type ListingJsonLdInput = {
  title: string
  description?: string | null
  url: string
  images?: ReadonlyArray<{ url: string } | null | undefined>
  priceCents?: number | null
  currency?: string | null
  condition?: 'new' | 'like_new' | 'good' | 'fair' | 'parts' | null
  /** False only when a managed item sold out (lib/types.ts `Listing.in_stock`). Absent ⇒ in stock. */
  inStock?: boolean
  /** >1 means the price is a «desde» price (lib/types.ts `Listing.variant_count`). */
  variantCount?: number
  sellerName?: string | null
}

const CONDITION: Record<NonNullable<ListingJsonLdInput['condition']>, string> = {
  new: 'https://schema.org/NewCondition',
  like_new: 'https://schema.org/UsedCondition',
  good: 'https://schema.org/UsedCondition',
  fair: 'https://schema.org/UsedCondition',
  parts: 'https://schema.org/DamagedCondition',
}

/**
 * schema.org `Product` for a listing, so Google (rich results, free listings) and answer engines can read the price
 * and availability. Returns null without a price: an `Offer` with no price is invalid markup, and a guessed price is
 * worse than none. A «desde» price (several variants) is an `AggregateOffer` with `lowPrice`, never an exact price.
 */
export function listingJsonLd(input: ListingJsonLdInput): Record<string, unknown> | null {
  const cents = input.priceCents ?? 0
  if (!(cents > 0)) return null
  const price = (cents / 100).toFixed(2)
  const currency = (input.currency || 'mxn').toUpperCase()
  const availability = input.inStock === false ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock'
  const images = (input.images ?? []).map((i) => i?.url).filter(isShareableImageUrl).slice(0, 6)
  const seller = input.sellerName ? { seller: { '@type': 'Organization', name: input.sellerName } } : {}
  const offers = (input.variantCount ?? 1) > 1
    ? { '@type': 'AggregateOffer', lowPrice: price, priceCurrency: currency, availability, url: input.url, ...seller }
    : { '@type': 'Offer', price, priceCurrency: currency, availability, url: input.url, ...seller }
  const description = shareDescription(input.description, 500)
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: input.title,
    url: input.url,
    ...(description ? { description } : {}),
    ...(images.length ? { image: images } : {}),
    ...(input.condition ? { itemCondition: CONDITION[input.condition] } : {}),
    offers,
  }
}

/** `JSON.stringify` for a `<script type="application/ld+json">`: escapes `<` so a title can never close the tag. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

/**
 * schema.org `Store` for a shop page (us-board S1.4: shop pages carried no structured data at all). Name, URL, the
 * description and the best image; nothing invented (no address, no rating) the shop has not given us.
 */
export function shopJsonLd(input: { name: string; url: string; description?: string | null; images?: ReadonlyArray<string | null | undefined> }): Record<string, unknown> {
  const image = (input.images ?? []).find(isShareableImageUrl)
  const description = shareDescription(input.description, 500)
  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: input.name,
    url: input.url,
    ...(description ? { description } : {}),
    ...(image ? { image } : {}),
  }
}
