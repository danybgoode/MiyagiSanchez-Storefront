import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { claimFromInsert, planSaleAnnouncement, type SaleFacts } from '../lib/sale-announcement'
import { COUNTER_PLACEHOLDER_EMAIL } from '../lib/in-person/notify-policy'

const sale = (over: Partial<SaleFacts> = {}): SaleFacts => ({
  productId: 'prod_1', fulfillmentMethod: 'shipping', buyerEmail: 'comprador@example.com', ...over,
})

test.describe('a paid order is announced once, to the right people', () => {
  test('the first delivery announces; a repeated one does not', () => {
    expect(claimFromInsert({ error: null })).toBe('claimed')
    expect(claimFromInsert({ error: { code: '23505' } })).toBe('already')
    expect(planSaleAnnouncement(sale(), 'claimed')).toEqual({ announce: true, buyer: 'confirmed', seller: 'shipping' })
    expect(planSaleAnnouncement(sale(), 'already')).toEqual({ announce: false })
  })

  test('a failed write is not "already announced": the sale is still announced', () => {
    // 22P02 is the exact failure that silenced every Mercado Pago sale: a Medusa id in a uuid column.
    const claim = claimFromInsert({ error: { code: '22P02', message: 'invalid input syntax for type uuid' } })
    expect(claim).toBe('unavailable')
    expect(planSaleAnnouncement(sale(), claim)).toMatchObject({ announce: true, buyer: 'confirmed', seller: 'shipping' })
  })

  test('the seller hears about a sale even when the buyer left no email', () => {
    expect(planSaleAnnouncement(sale({ buyerEmail: null }), 'claimed')).toEqual({ announce: true, buyer: null, seller: 'shipping' })
  })

  test('each way of delivering gets its own message', () => {
    const kinds = (fulfillmentMethod: string | null) => planSaleAnnouncement(sale({ fulfillmentMethod }), 'claimed')
    expect(kinds('local_pickup')).toMatchObject({ buyer: 'pickup', seller: 'pickup' })
    for (const m of [null, 'none', 'coord', 'rental']) expect(kinds(m)).toMatchObject({ buyer: 'coordinated', seller: 'coordinated' })
    expect(kinds('digital')).toMatchObject({ buyer: 'confirmed', seller: 'sold' })
  })

  test('a counter sale does not notify the merchant who rang it up, nor the placeholder address', () => {
    expect(planSaleAnnouncement(sale({ source: 'in_person' }), 'claimed')).toMatchObject({ buyer: 'confirmed', seller: null })
    expect(planSaleAnnouncement(sale({ source: 'in_person', buyerEmail: COUNTER_PLACEHOLDER_EMAIL }), 'claimed'))
      .toEqual({ announce: true, buyer: null, seller: null })
  })

  test('a support payment sends no product emails', () => {
    expect(planSaleAnnouncement(sale({ isSupport: true }), 'claimed')).toEqual({ announce: true, buyer: null, seller: null })
  })

  test('both providers and the safety net announce through the one path', () => {
    for (const route of ['webhooks/stripe', 'webhooks/mercadopago', 'cron/reconcile-checkouts']) {
      const source = readFileSync(`app/api/${route}/route.ts`, 'utf8')
      expect(source, route).toContain('announceSale({')
      expect(source, route).toContain('completeCart(')
    }
    // Mercado Pago's own-account path (`?seller_id=`) is the one that was silent.
    const mp = readFileSync('app/api/webhooks/mercadopago/route.ts', 'utf8')
    expect(mp.slice(mp.indexOf('async function handleMarketplaceMpPayment'), mp.indexOf('export async function POST'))).toContain('announceSale({')
  })
})
