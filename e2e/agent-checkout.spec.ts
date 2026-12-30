import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { agentCheckoutTarget, checkoutPageUrl } from '../lib/agent-checkout-target'

test.describe('the payment link an agent asks for', () => {
  test('a boxed product goes to our checkout page: nobody pays before there is an address', () => {
    expect(agentCheckoutTarget({ listingType: 'product', seatedEvent: false })).toBe('page')
    for (const listingType of ['service', 'rental', null]) expect(agentCheckoutTarget({ listingType, seatedEvent: false })).toBe('page')
  })
  test('a file or a ticket has nothing left to choose: straight to the payment', () => {
    expect(agentCheckoutTarget({ listingType: 'digital', seatedEvent: false })).toBe('cart')
    expect(agentCheckoutTarget({ listingType: 'service', seatedEvent: true })).toBe('cart')
  })
  test('an accepted offer needs its buyer signed in, so it is always the page', () => {
    expect(agentCheckoutTarget({ listingType: 'digital', seatedEvent: false, offerId: 'off_1' })).toBe('page')
  })
  test('the page link carries what the agent already knows', () => {
    const url = new URL(checkoutPageUrl('https://miyagisanchez.com', { listingId: 'prod_1', provider: 'stripe', offerId: 'off 1&x=2' }))
    expect(url.pathname).toBe('/checkout')
    expect(Object.fromEntries(url.searchParams)).toEqual({ listingId: 'prod_1', market: 'mx', provider: 'stripe', offerId: 'off 1&x=2' })
  })

  test('both published addresses use the real cart, and nothing builds a listing payment on the side', () => {
    for (const path of ['app/api/stripe/checkout/route.ts', 'app/api/mp/checkout/route.ts']) {
      expect(readFileSync(path, 'utf8'), path).toContain('agentCheckout(')
    }
    expect(readFileSync('lib/agent-checkout.ts', 'utf8')).toContain('startCheckout({')
    expect(readFileSync('lib/mercadopago.ts', 'utf8')).not.toContain('new Preference(')
    expect(existsSync('lib/order-mirror.ts')).toBe(false)
  })
})
