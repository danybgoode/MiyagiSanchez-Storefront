import { test, expect } from '@playwright/test'
import { describeStock, locationAddress, placesToCount, readLocationFields, type VariantStock } from '../lib/stock-locations'
import { PARTNER_READ_TOOLS } from '../lib/partner-tools'

const place = (id: string, available: number, reserved = 0) => ({ location_id: id, name: id, available, reserved })
const variant = (over: Partial<VariantStock> = {}): VariantStock => ({
  variant_id: 'v1', title: 'Negro M', sku: null, tracked: true, total: 5, locations: [place('Tienda', 3), place('Bodega', 2, 1)], ...over,
})

test.describe('stock locations', () => {
  test('two or more places are counted one by one; one place keeps the single total', () => {
    expect(placesToCount([variant()])?.variant_id).toBe('v1')
    expect(placesToCount([variant({ locations: [place('Tienda', 5)] })])).toBeNull()
  })

  test('a product with no inventory, or whose stock could not be read, keeps the ordinary field', () => {
    expect(placesToCount([variant({ tracked: false, total: null })])).toBeNull()
    expect(placesToCount(null)).toBeNull()
  })

  test('with several variants, the one asked for is the one counted; none is guessed', () => {
    const list = [variant(), variant({ variant_id: 'v2', locations: [place('Tienda', 9), place('Bodega', 0)] })]
    expect(placesToCount(list, 'v2')?.locations[0].available).toBe(9)
    expect(placesToCount(list)).toBeNull()
    expect(placesToCount(list, 'other')).toBeNull()
  })

  test('an agent reads each place with its id, and sold units apart from units for sale', () => {
    const text = describeStock([variant()])
    expect(text).toContain('5 a la venta en total')
    expect(text).toContain('Tienda (location_id: `Tienda`): 3 a la venta\n')
    expect(text).toContain('Bodega (location_id: `Bodega`): 2 a la venta, 1 por entregar')
  })

  test('only known address fields are sent, and a missing one is not sent as empty', () => {
    expect(readLocationFields({ name: ' Tienda ', seller_slug: 'otra', city: 3 })).toEqual({ name: 'Tienda' })
    expect(locationAddress({ address: 'Canal del Norte 1', city: null, province: 'CDMX', postal_code: null })).toBe('Canal del Norte 1, CDMX')
  })

  test('a read-only partner may look at stock but not change it', () => {
    expect(PARTNER_READ_TOOLS.has('get_listing_stock')).toBe(true)
    for (const t of ['create_stock_location', 'update_stock_location', 'set_listing_stock']) expect(PARTNER_READ_TOOLS.has(t)).toBe(false)
  })
})
