import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

/**
 * The payment-link addresses published to agents sell in Mexico only.
 *
 * A US seller is paid by a direct charge on their own account, through /api/ucp/checkout-session. These addresses
 * read the listing in the Mexican market, so a US product is "not found" before any cart exists, and the cart they
 * open is a Mexican one.
 */
const SOURCE = fs.readFileSync(path.join(import.meta.dirname, '..', 'lib/agent-checkout.ts'), 'utf8')

test.describe('agent payment links · Mexico only', () => {
  test('the listing is read in the Mexican market, and refused, before a cart is opened', () => {
    const read = SOURCE.indexOf("getSellableListing(productId)")
    const refusal = SOURCE.indexOf("refuse(404, 'LISTING_NOT_FOUND'")
    const cart = SOURCE.indexOf('await startCheckout({')
    expect(read).toBeGreaterThan(-1)
    expect(refusal).toBeGreaterThan(read)
    expect(cart).toBeGreaterThan(refusal)
  })

  test('the cart is a Mexican one, and nothing here talks to a payment provider directly', () => {
    expect(SOURCE).toContain("market: 'mx',")
    expect(SOURCE).not.toMatch(/from '@\/lib\/(stripe|mercadopago)'/)
  })
})
