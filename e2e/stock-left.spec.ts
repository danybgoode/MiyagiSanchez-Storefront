import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { stockLeft } from '../lib/stock-left'

/** One sale used to decline every other open offer on the product, however many units were left. */
test.describe('offers stay open while there is stock', () => {
  test('sold out means tracked stock at zero, and nothing else', () => {
    expect(stockLeft({ manage_inventory: true, available_quantity: 3 })).toBe('left')
    expect(stockLeft({ manage_inventory: true, available_quantity: 0 })).toBe('sold_out')
    expect(stockLeft({ manage_inventory: true, available_quantity: 0, allow_backorder: true })).toBe('left')
    expect(stockLeft({ manage_inventory: false, available_quantity: null })).toBe('left')
    expect(stockLeft({ manage_inventory: true, available_quantity: null })).toBe('unknown')
    expect(stockLeft(null)).toBe('unknown')
  })

  test('a sale declines other offers only when sold out, from a fresh count', () => {
    const offers = readFileSync('lib/offer-state.ts', 'utf8')
    const gate = offers.indexOf("stock !== 'sold_out') return")
    expect(gate).toBeGreaterThan(-1)
    expect(gate).toBeLessThan(offers.indexOf("status: 'declined'"))
    expect(offers).not.toContain("status: 'sold'")
    expect(readFileSync('lib/sellable-listing.ts', 'utf8')).toContain('readOwnedShopListingFresh(slug, id)')
  })
})
