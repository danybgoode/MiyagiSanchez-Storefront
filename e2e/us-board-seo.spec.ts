import { expect, test } from '@playwright/test'
import { marketCatalogMetadata } from '../lib/market-seo'

// us-board S1.4 — a category is its own page: its own title and a canonical that keeps ?category=.

test('a known category gets its own title and a self canonical; the bare catalog names itself', () => {
  const cat = marketCatalogMetadata('mx', { category: 'electronica' })
  expect(String(cat.alternates?.canonical)).toMatch(/\/mx\/l\?category=electronica$/)
  expect(cat.title).toEqual({ absolute: 'Electrónica en venta — Miyagi Sánchez' })
  const bare = marketCatalogMetadata('us', {})
  expect(String(bare.alternates?.canonical)).toMatch(/\/us\/l$/)
  expect(bare.openGraph?.locale).toBe('en_US')
  expect(marketCatalogMetadata('us', { category: 'electronica' }).title).not.toEqual(bare.title)
})

test('an unknown category never becomes a canonical (no index of junk params)', () => {
  expect(String(marketCatalogMetadata('mx', { category: '<script>' }).alternates?.canonical)).toMatch(/\/mx\/l$/)
})

// us-board S1.3 — www is a duplicate (→ apex); us. is the US short address (→ /us). GET only.
import { platformAliasRedirect, shopSlugFromHost } from '../lib/subdomain'

test('www forwards to the apex, us. forwards to /us, keeping path and query; POST is left alone', () => {
  expect(platformAliasRedirect('www.miyagisanchez.com', 'GET', '/mx/l', '?q=a')?.toString()).toBe('https://miyagisanchez.com/mx/l?q=a')
  expect(platformAliasRedirect('us.miyagisanchez.com', 'GET', '/', '?utm_campaign=us-board')?.toString()).toBe('https://miyagisanchez.com/us?utm_campaign=us-board')
  expect(platformAliasRedirect('us.miyagisanchez.com:443', 'HEAD', '/booth', '')?.toString()).toBe('https://miyagisanchez.com/us/booth')
  expect(platformAliasRedirect('us.miyagisanchez.com', 'GET', '/us/l', '')?.toString()).toBe('https://miyagisanchez.com/us/l')
  expect(platformAliasRedirect('us.miyagisanchez.com', 'GET', '//evil.com', '')?.host).toBe('miyagisanchez.com')
  expect(platformAliasRedirect('www.miyagisanchez.com', 'POST', '/api/x', '')).toBeNull()
  expect(platformAliasRedirect('miyagisanchez.com', 'GET', '/', '')).toBeNull()
  expect(platformAliasRedirect('tamales.miyagisanchez.com', 'GET', '/', '')).toBeNull()
  expect(shopSlugFromHost('us.miyagisanchez.com')).toBeNull()
})

// us-board S1.4 — share cards and structured data.
import { shareMetadata, shareDescription, shopDescription, shopJsonLd, US_SHARE_IMAGE, PUESTO_SHARE_IMAGE } from '../lib/share-metadata'
import { aboutLlmsTxt } from '../lib/about-agent'

test('a US page shares in English with the US card; a description never passes 160 characters', () => {
  const og = shareMetadata({ title: 'Press', url: 'https://miyagisanchez.com/us/s/press', images: [], fallback: US_SHARE_IMAGE, locale: 'en_US' }).openGraph as Record<string, unknown>
  expect(og.locale).toBe('en_US')
  expect(JSON.stringify(og.images)).toContain('/og/us')
  expect(JSON.stringify(og.images)).not.toContain(PUESTO_SHARE_IMAGE.url)
  expect(shareDescription('word '.repeat(400))!.length).toBeLessThanOrEqual(160)
  expect(shopDescription('Press', null, null, 'en')).toMatch(/^Shop Press/)
})

test('a shop page carries a schema.org Store with its best real image only', () => {
  const ld = shopJsonLd({ name: 'Press', url: 'https://miyagisanchez.com/us/s/press', images: [undefined, 'not-a-url', 'https://r2/logo.png'] })
  expect(ld).toMatchObject({ '@type': 'Store', name: 'Press', image: 'https://r2/logo.png' })
})

test('llms.txt names the US marketplace', () => {
  expect(aboutLlmsTxt('https://miyagisanchez.com')).toContain('https://miyagisanchez.com/us/l')
})
