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
