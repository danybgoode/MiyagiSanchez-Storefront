import { expect, test } from '@playwright/test'
import { forwardToTally } from '../lib/tally-events'
import { shopFacts } from '../lib/tally-shop-facts'

// What tally reads to count shops that buyers actually reached (pure; no server, no database).
const shop = (id: string, slug: string | null, owner: string | null) => ({ id, slug, clerk_user_id: owner, created_at: '2026-11-01T00:00:00Z' })

test.describe('tally shop facts', () => {
  test('claimed shops only, live listings only, oldest first', () => {
    const out = shopFacts(
      [shop('1', 'a', 'u1'), shop('2', 'gem', null), shop('3', null, 'u3')],
      [
        { shop_id: '1', status: 'active', created_at: '2026-11-05T00:00:00Z' },
        { shop_id: '1', status: 'active', created_at: '2026-11-02T00:00:00Z' },
        { shop_id: '1', status: 'draft', created_at: '2026-11-01T00:00:00Z' },
        { shop_id: '2', status: 'active', created_at: '2026-11-01T00:00:00Z' },
      ],
      [],
      new Map([['a', []]]),
    )
    expect(out).toEqual([
      { slug: 'a', opened_at: '2026-11-01T00:00:00Z', live: ['2026-11-02T00:00:00Z', '2026-11-05T00:00:00Z'], conversations: [], orders: [] },
    ])
  })

  test('a conversation names the buyer only by their own shop, and a shop writing to itself is dropped', () => {
    const convo = (buyer: string) => ({ shop_id: '1', buyer_clerk_user_id: buyer, seller_clerk_user_id: 'u1', created_at: '2026-11-03T00:00:00Z' })
    const [a] = shopFacts([shop('1', 'a', 'u1'), shop('2', 'b', 'u2')], [], [convo('u1'), convo('u2'), convo('u9')], new Map())
    expect(a.conversations.map((c) => c.by)).toEqual(['b', null])
    expect(JSON.stringify(a)).not.toContain('u9')
  })

  test('orders that could not be read stay null, never an empty list', () => {
    const out = shopFacts([shop('1', 'a', 'u1')], [], [], new Map([['a', null]]))
    expect(out[0].orders).toBeNull()
  })

  test('a WhatsApp order tap reaches tally with the shop, and nothing else from the params', () => {
    const sent: unknown[] = []
    expect(forwardToTally('catalog_order_whatsapp', { shop_slug: 'ylai-studio', product_id: 'prod_1' }, (n, p) => sent.push([n, p]))).toBe(true)
    expect(sent).toEqual([['catalog_order_whatsapp', { shop: 'ylai-studio' }]])
  })

  test('a finished claim reaches tally with the shop it claimed (the outbound campaign\'s outcome)', () => {
    const sent: unknown[] = []
    expect(forwardToTally('shop_claimed', { shop_slug: 'heleh-ceramica', email: 'x@y.mx' }, (n, p) => sent.push([n, p]))).toBe(true)
    expect(sent).toEqual([['shop_claimed', { shop: 'heleh-ceramica' }]])
  })
})
