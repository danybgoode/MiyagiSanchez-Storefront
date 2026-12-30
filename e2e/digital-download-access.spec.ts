import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { paidOrderFor, type BuyerOrder } from '../lib/digital-download-access'

const order = (over: Partial<BuyerOrder> = {}): BuyerOrder => ({
  id: 'order_1', status: 'paid', payment_captured: true, line_items: [{ product_id: 'prod_file' }], ...over,
})

test.describe('who may download a digital product', () => {
  test('a buyer whose own order holds it and is paid', () => {
    expect(paidOrderFor('prod_file', [order({ id: 'order_0', line_items: [{ product_id: 'prod_other' }] }), order()])?.id).toBe('order_1')
  })
  test('"paid" is not proof of money: an order that was only authorized does not open the file', () => {
    expect(paidOrderFor('prod_file', [order({ payment_captured: false })])).toBeNull()
    expect(paidOrderFor('prod_file', [order({ payment_captured: undefined })])).toBeNull()
  })
  test('another product, a refund, or no orders at all do not open it', () => {
    expect(paidOrderFor('prod_other', [order()])).toBeNull()
    for (const status of ['refunded', 'cancelled', 'canceled', 'returned']) expect(paidOrderFor('prod_file', [order({ status })]), status).toBeNull()
    expect(paidOrderFor('prod_file', [])).toBeNull()
  })

  test('the order page asks the product, because Medusa calls every ordered item a "product"', () => {
    const page = readFileSync('app/(shell)/account/orders/[id]/page.tsx', 'utf8')
    expect(page).toContain('downloadProductId={await downloadableProduct(order)}')
    expect(readFileSync('app/(shell)/account/orders/[id]/OrderTrackingClient.tsx', 'utf8')).not.toMatch(/listing_type === 'digital'/)
  })
})
