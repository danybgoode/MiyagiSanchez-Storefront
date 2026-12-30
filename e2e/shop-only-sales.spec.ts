import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { orderMarket } from '../lib/order-market'

/**
 * A product a shop never put on the marketplace is "not found" to the marketplace read. On 2026-12-30 that meant a paid
 * shop-only sale emailed nobody, and agents could not buy it.
 */
test.describe('shop-only products are sold like any other', () => {
  test('sale messages, payment links and downloads look beyond the marketplace', () => {
    for (const file of [
      'lib/announce-sale.ts', 'lib/agent-checkout.ts', 'app/api/sell/listing/[id]/download/route.ts',
      'app/(shell)/account/orders/[id]/page.tsx', 'app/(shell)/payment/success/page.tsx',
    ]) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).toContain('getSellableListing(')
      expect(source, file).not.toMatch(/\bgetListing\(|\/store\/listings\//)
    }
  })

  test('a US sale is looked up in the US, by its stamp or else by its money', () => {
    expect(orderMarket('us', 'mxn')).toBe('us')
    expect(orderMarket('mx', 'USD')).toBe('mx')
    expect(orderMarket(undefined, 'USD')).toBe('us')
    expect(orderMarket('fr', 'MXN')).toBe('mx')
  })
})
