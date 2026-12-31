import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { startCheckout } from '../lib/cart'
import { fillPack, groupSizes, keepBuyable, linesTotal, nextStep, packCheckoutPath, packOrder, packSteps, priceLines, readPicks, readShopPacks, totalPieces, writePicks, type PackGroup, type ShopPacks } from '../lib/mixed-packs'
import { readPriceGrid, type PriceGridTier } from '../lib/price-grid'

/** «Arma tu paquete»: the total a buyer sees must be the one the backend charges, and a link must never carry a price. */
const ladder = (one: number, dozen: number): PriceGridTier[] => [{ min_quantity: 1, max_quantity: 11, amount: one }, { min_quantity: 12, max_quantity: null, amount: dozen }]
const variant = (id: string, size: string, available: number | null, tiers = ladder(5000, 3500)) => ({ id, options: { Talla: size }, manage_inventory: available !== null, available, tiers })
const socks: PackGroup = {
  key: 'calcetines', name: 'Calcetines',
  products: [
    { id: 'prod_a', title: 'Chiles', image: null, variants: [variant('variant_a1', 'Chica', 20), variant('variant_a2', 'Grande', 0)] },
    { id: 'prod_b', title: 'Nopales', image: null, variants: [variant('variant_b1', 'Chica', 4), variant('variant_b2', 'Grande', null, ladder(6000, 4200))] },
  ],
}
const packs: ShopPacks = { groups: [socks, { key: 'trusas', name: 'Trusas', products: [{ id: 'prod_c', title: 'Trusa', image: null, variants: [variant('variant_c1', 'Chica', null)] }] }], currency: 'MXN', sellerId: 'sel_1', market: 'mx' }

test.describe('mixed packs · price', () => {
  test('pieces of different prints and sizes reach the dozen price together, each on its own list', () => {
    const lines = priceLines(socks, { variant_a1: 5, variant_b2: 7 })
    expect(lines.map((l) => [l.variant.id, l.quantity, l.unitCents])).toEqual([['variant_a1', 5, 3500], ['variant_b2', 7, 4200]])
    expect(linesTotal(lines)).toBe(5 * 3500 + 7 * 4200)
    expect(linesTotal(priceLines(socks, { variant_a1: 11 }))).toBe(11 * 5000)
  })

  test('one group never helps another', () => {
    const { lines } = packOrder(packs, { variant_a1: 6, variant_c1: 6 })
    expect(lines.map((l) => l.unitCents)).toEqual([5000, 5000])
  })

  test('the price list says «desde» only when the prices differ, and what is missing for the next price', () => {
    expect(packSteps(socks.products)).toEqual([{ from: 1, cents: 5000, exact: false }, { from: 12, cents: 3500, exact: false }])
    expect(packSteps(socks.products.slice(0, 1))).toEqual([{ from: 1, cents: 5000, exact: true }, { from: 12, cents: 3500, exact: true }])
    expect(nextStep(socks, { variant_a1: 9 })).toEqual({ missing: 3, cents: 3500, exact: true })
    expect(nextStep(socks, { variant_a1: 12 })).toBeNull()
  })
})

test.describe('mixed packs · stock', () => {
  test('filling a dozen spreads it over the prints and never passes what is left', () => {
    const filled = fillPack(socks, {}, 12, 'Chica')
    expect(filled).toEqual({ variant_a1: 8, variant_b1: 4 })
    expect(totalPieces(fillPack({ ...socks, products: socks.products.slice(1) }, {}, 12, 'Chica'))).toBe(4)
    expect(groupSizes(socks)).toEqual(['Chica', 'Grande'])
  })

  test('an old link loses what ran out, and says so', () => {
    expect(keepBuyable(socks, { variant_a2: 2, variant_b1: 9, variant_x: 3 })).toEqual({ variant_b1: 4 })
    expect(packOrder(packs, { variant_b1: 9 }).dropped).toBe(true)
    expect(packOrder(packs, { variant_b1: 4 }).dropped).toBe(false)
    expect(packOrder(packs, { variant_b1: 4, variant_gone: 1 }).dropped).toBe(true)
  })
})

test.describe('mixed packs · the link', () => {
  test('comes back the same and holds pieces only', () => {
    const picks = { variant_a1: 5, variant_b2: 7 }
    const url = new URL(packCheckoutPath('bonetera-nacional', picks), 'https://miyagisanchez.com')
    expect(readPicks(url.searchParams.get('piezas'))).toEqual(picks)
    expect([...url.searchParams.keys()]).toEqual(['tienda', 'piezas'])
    expect(writePicks({ variant_a1: 0 })).toBe('')
  })

  test('anything else in it is ignored', () => {
    expect(readPicks('variant_a1:-2,variant_a1:1.5,variant_a1:0,prod_a:3,variant_a1:1:99,javascript:1')).toEqual({})
    expect(readPicks('variant_a:9999,variant_b:9999')).toEqual({})
    expect(readPicks(['variant_a1:1'])).toEqual({})
  })
})

test.describe('mixed packs · what the backend says', () => {
  test('a damaged product is left out, and an answer without currency or shop is no answer', () => {
    const raw = { groups: [{ key: 'k', name: 'K', products: [{ id: 'p', title: 'P', variants: [{ id: 'variant_1', options: {}, tiers: ladder(2, 1) }, { id: 'variant_2', options: {}, tiers: [] }] }, { id: 'q', title: 'Q', variants: [] }] }], currency: 'MXN', seller_id: 's', market_code: 'mx' }
    const read = readShopPacks(raw)!
    expect(read.groups[0].products.map((p) => p.variants.map((v) => v.id))).toEqual([['variant_1']])
    expect(readShopPacks({ ...raw, currency: undefined })).toBeNull()
    expect(readShopPacks(null)).toBeNull()
  })

  test('the price list of a product carries its group and stock; an older backend says neither', () => {
    const grid = { product_id: 'p', mix_group: 'Calcetines', variants: [{ id: 'v', options: {}, available: 0, tiers: ladder(2, 1) }] }
    expect(readPriceGrid(grid)).toMatchObject({ mix_group: 'Calcetines', variants: [{ available: 0 }] })
    expect(readPriceGrid({ product_id: 'p', variants: [{ id: 'v', options: {}, tiers: ladder(2, 1) }] })).toMatchObject({ mix_group: null, variants: [{ available: null }] })
  })
})

test('checkout sends every size of the pack with its pieces, in one cart request, and never a price', async () => {
  const sent: Array<{ path: string; body: Record<string, unknown> }> = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    if (init?.method === 'POST') sent.push({ path: url.pathname, body: JSON.parse(String(init.body)) })
    const answer = url.pathname === '/store/carts' ? { cart: { id: 'cart_1' } }
      : url.pathname.endsWith('/start-checkout') ? { redirect_url: 'https://pay.example/1', cart_id: 'cart_1' }
      : url.pathname.startsWith('/store/carts/') ? { cart: { subtotal: 100, items: [{ unit_price: 100 }] } }
      : url.pathname.startsWith('/store/products/') ? { product: { id: url.pathname.split('/').pop(), metadata: null, variants: [{ id: 'variant_a1' }, { id: 'variant_b2' }] } }
      : { listing: { id: url.pathname.split('/').pop(), medusa_product_id: url.pathname.split('/').pop() }, market_code: 'mx' }
    return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  try {
    await startCheckout({ provider: 'mercadopago', sellerId: 'sel_1', items: [{ productId: 'prod_a', variantId: 'variant_a1', quantity: 5 }, { productId: 'prod_b', variantId: 'variant_b2', quantity: 7 }] } as Parameters<typeof startCheckout>[0])
  } finally { globalThis.fetch = realFetch }
  const cart = sent.filter((s) => s.path === '/store/carts')
  expect(cart).toHaveLength(1)
  expect(cart[0].body.items).toEqual([expect.objectContaining({ variant_id: 'variant_a1', quantity: 5 }), expect.objectContaining({ variant_id: 'variant_b2', quantity: 7 })])
  expect(JSON.stringify(sent)).not.toContain('price')
})

test('every shipping quote says how many pieces travel', () => {
  // The backend signs the quote for these pieces and refuses the order when they differ (backend #281).
  const read = (p: string) => readFileSync(p, 'utf8')
  expect(read('app/(shell)/checkout/CheckoutExperience.tsx')).toMatch(/pieces: piecesByProduct\(items\)[\s\S]{0,80}\[listingId\]: quantity/)
  expect(read('lib/ucp/fulfillment-server.ts')).toContain('pieces: { [input.listingId]: input.quantity ?? 1 }')
  expect(read('app/components/CheckoutPayButton.tsx')).toContain('quantity: item.quantity')
})
