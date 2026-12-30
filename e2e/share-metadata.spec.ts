import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  PUESTO_SHARE_IMAGE,
  emptyShopRobots,
  isShareableImageUrl,
  jsonLdScript,
  listingJsonLd,
  shareDescription,
  shareMetadata,
  shopDescription,
} from '../lib/share-metadata'
import { PLATFORM_SITEMAP_ENTRIES } from '../lib/market-sitemap'
import { aboutLlmsTxt } from '../lib/about-agent'
import { PUESTO_LISTING_CAP } from '../lib/puesto'
import { PLAN_ALLOWANCES } from '../lib/plan-allowances'

/**
 * How a shared link looks (organic audit 2026-12-01). Listing, shop and /puesto pages set an `openGraph` with no
 * image, which in Next REPLACES the layout's: every link pasted in WhatsApp or Marketplace showed as a bare text
 * card, and the site-wide `twitter` text leaked onto every listing. Pure: no server.
 */

const og = (m: ReturnType<typeof shareMetadata>) => m.openGraph as Record<string, unknown>
const tw = (m: ReturnType<typeof shareMetadata>) => m.twitter as Record<string, unknown>

test.describe('share-metadata · the share card always has a picture', () => {
  test('a page with its own photo shares that photo, in both openGraph and twitter', () => {
    const m = shareMetadata({ title: 'Bici casi nueva', url: 'https://miyagisanchez.com/mx/l/prod_1', images: [{ url: 'https://cdn.example/bici.jpg' }], fallback: PUESTO_SHARE_IMAGE })
    expect(og(m).images).toEqual([{ url: 'https://cdn.example/bici.jpg' }])
    expect(tw(m).images).toEqual(['https://cdn.example/bici.jpg'])
    expect(tw(m).card).toBe('summary_large_image')
  })

  test('a page with no usable photo falls back to the Puesto image, never to nothing', () => {
    for (const images of [[], undefined, [null], [{ url: '' }], [{ url: '/relative.jpg' }], [{ url: 'data:image/png;base64,xx' }]]) {
      const m = shareMetadata({ title: 'Lote de ropa', url: 'https://miyagisanchez.com/mx/l/prod_2', images, fallback: PUESTO_SHARE_IMAGE })
      expect(og(m).images).toEqual([PUESTO_SHARE_IMAGE])
      expect(tw(m).images).toEqual([PUESTO_SHARE_IMAGE.url])
    }
  })

  test('the twitter card carries the PAGE title and description, not the site-wide pitch', () => {
    const m = shareMetadata({ title: 'Lote de ropa tallas M y L', description: 'Ropa variada en excelentes condiciones.', url: 'https://miyagisanchez.com/mx/l/prod_2', fallback: PUESTO_SHARE_IMAGE })
    expect(tw(m).title).toBe('Lote de ropa tallas M y L')
    expect(tw(m).description).toBe('Ropa variada en excelentes condiciones.')
    expect(og(m).title).toBe('Lote de ropa tallas M y L')
    expect(og(m).url).toBe('https://miyagisanchez.com/mx/l/prod_2')
    expect(og(m).siteName).toBe('Miyagi Sánchez')
  })

  test('only absolute http(s) URLs count as a share image', () => {
    expect(isShareableImageUrl('https://a.b/c.jpg')).toBe(true)
    expect(isShareableImageUrl('http://a.b/c.jpg')).toBe(true)
    expect(isShareableImageUrl('/og/puesto.jpg')).toBe(false)
    expect(isShareableImageUrl('')).toBe(false)
    expect(isShareableImageUrl(undefined)).toBe(false)
  })

  test('descriptions are flattened and cut at a word, with an ellipsis', () => {
    expect(shareDescription('  uno\n\n dos  ')).toBe('uno dos')
    expect(shareDescription('')).toBeUndefined()
    const long = 'palabra '.repeat(60)
    const cut = shareDescription(long, 50)!
    expect(cut.length).toBeLessThanOrEqual(50)
    expect(cut.endsWith('…')).toBe(true)
    expect(cut).not.toMatch(/ …$/)
  })

  test('a shop with no tagline or description still gets a sentence', () => {
    expect(shopDescription('Xolo Vintage')).toContain('Xolo Vintage')
    expect(shopDescription('X', 'Ropa de los 90', 'otra')).toBe('Ropa de los 90')
    expect(shopDescription('X', null, 'Ropa usada')).toBe('Ropa usada')
  })

  test('the Puesto image exists in public/ at the size the card declares', () => {
    const file = readFileSync(join(process.cwd(), 'public', 'og', 'puesto.jpg'))
    // JPEG SOF0/SOF2 marker carries height then width
    let i = 2
    let size: [number, number] | null = null
    while (i < file.length) {
      const marker = file[i + 1]
      const len = file.readUInt16BE(i + 2)
      if (marker === 0xc0 || marker === 0xc2) { size = [file.readUInt16BE(i + 7), file.readUInt16BE(i + 5)]; break }
      i += 2 + len
    }
    expect(size).toEqual([PUESTO_SHARE_IMAGE.width, PUESTO_SHARE_IMAGE.height])
    expect(PUESTO_SHARE_IMAGE.url).toBe('https://miyagisanchez.com/og/puesto.jpg')
  })
})

test.describe('share-metadata · the pages use it (sweep the source, not one door)', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
  for (const file of ['app/(shell)/l/[id]/ListingRenderer.tsx', 'app/(shell)/s/[slug]/ShopRenderer.tsx', 'app/(shell)/puesto/page.tsx']) {
    test(`${file} builds its share card with shareMetadata and no hand-written openGraph`, () => {
      const src = read(file)
      expect(src).toContain('shareMetadata(')
      expect(src).not.toMatch(/openGraph:\s*\{/)
    })
  }
})

test.describe('share-metadata · an empty shop stays out of search results', () => {
  test('nothing on sale: not indexed, links still followed', () => {
    expect(emptyShopRobots({ listings: [], complete: true })).toEqual({ robots: { index: false, follow: true } })
  })

  test('one product, or a read that failed, leaves the page indexable', () => {
    expect(emptyShopRobots({ listings: [{ id: 'prod_1' }], complete: true })).toEqual({})
    expect(emptyShopRobots({ listings: [], complete: false })).toEqual({})
    expect(emptyShopRobots({ listings: [{ id: 'prod_1' }], complete: false })).toEqual({})
  })

  test('both shop addresses (marketplace and own domain) use it', () => {
    const src = readFileSync(join(process.cwd(), 'app/(shell)/s/[slug]/ShopRenderer.tsx'), 'utf8')
    expect(src).toContain('emptyShopRobots(await readShopListings(shop.slug))')
    expect(src.match(/\.\.\.robots,/g)).toHaveLength(2)
  })
})

test.describe('share-metadata · Product markup for listings', () => {
  const base = { title: 'Bici casi nueva', url: 'https://miyagisanchez.com/mx/l/prod_1', currency: 'mxn', images: [{ url: 'https://cdn.example/bici.jpg' }] }

  test('no price, no markup: an Offer without a price is invalid', () => {
    expect(listingJsonLd({ ...base, priceCents: null })).toBeNull()
    expect(listingJsonLd({ ...base, priceCents: 0 })).toBeNull()
  })

  test('a priced listing is a Product with an Offer in pesos', () => {
    const ld = listingJsonLd({ ...base, priceCents: 250000, condition: 'like_new', sellerName: 'Bicis Toño' })!
    expect(ld['@type']).toBe('Product')
    expect(ld.image).toEqual(['https://cdn.example/bici.jpg'])
    expect(ld.itemCondition).toBe('https://schema.org/UsedCondition')
    expect(ld.offers).toEqual({ '@type': 'Offer', price: '2500.00', priceCurrency: 'MXN', availability: 'https://schema.org/InStock', url: base.url, seller: { '@type': 'Organization', name: 'Bicis Toño' } })
  })

  test('a «desde» price (several variants) is an AggregateOffer with lowPrice, never an exact price', () => {
    const offers = listingJsonLd({ ...base, priceCents: 9900, variantCount: 3 })!.offers as Record<string, unknown>
    expect(offers['@type']).toBe('AggregateOffer')
    expect(offers.lowPrice).toBe('99.00')
    expect(offers.price).toBeUndefined()
  })

  test('sold out reads OutOfStock; unknown stock reads InStock', () => {
    expect((listingJsonLd({ ...base, priceCents: 100, inStock: false })!.offers as Record<string, unknown>).availability).toBe('https://schema.org/OutOfStock')
    expect((listingJsonLd({ ...base, priceCents: 100 })!.offers as Record<string, unknown>).availability).toBe('https://schema.org/InStock')
  })

  test('a title can never close the script tag', () => {
    const html = jsonLdScript(listingJsonLd({ ...base, title: 'x</script><script>alert(1)</script>', priceCents: 100 }))
    expect(html).not.toContain('</script>')
    expect(JSON.parse(html).name).toBe('x</script><script>alert(1)</script>')
  })
})

test.describe('the Puesto is findable', () => {
  test('/puesto is in the platform sitemap', () => {
    expect(PLATFORM_SITEMAP_ENTRIES.map((e) => e.path)).toContain('/puesto')
  })

  test('llms.txt names the Puesto with the limits the code enforces', () => {
    const txt = aboutLlmsTxt('https://miyagisanchez.com')
    expect(txt).toContain('## The free Puesto')
    expect(txt).toContain(`Up to ${PUESTO_LISTING_CAP} live listings`)
    expect(txt).toContain(`${PLAN_ALLOWANCES.puesto.photosPerMonth} AI photos`)
    expect(txt).toContain(`${PLAN_ALLOWANCES.puesto.chatAnswersPerMonth} chat answers`)
    expect(txt).toContain('https://miyagisanchez.com/puesto')
  })
})
