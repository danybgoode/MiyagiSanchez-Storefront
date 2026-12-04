import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { listingReadiness, ownerShopFacts, publicShopFacts } from '../lib/listing-readiness'
import { offerCanProceed } from '../lib/shop-collect'
import { SELLER_NAV, SELLER_NAV_MOBILE_OVERFLOW_GROUPS, SELLER_NAV_MOBILE_PRIMARY, filterNavByMarket } from '../lib/seller-nav'
import { createSellerCopyTransform } from '../lib/seller-copy'
import { computeShopCompletion } from '../lib/setup-guide'
import { readsAsSpanish, spanishCopyCandidates } from '../scripts/derive-seller-locale-population'

const json = (f: string) => JSON.parse(readFileSync(new URL(`../locales/${f}.json`, import.meta.url), 'utf8'))
const population = json('seller-population') as { direct: string[]; entries: Array<{ key: string; source: string }> }
const en = json('en') as { sellerCopy: Record<string, string> }

// us-board S3.1 — a US maker runs their booth in English, with the tools that exist in the US, and can actually sell.

const stripeV2 = { api_generation: 'v2', merchant_configuration: 'active', card_payments_status: 'active', blocking_requirements: [] }
const meta = (market: string, shipping?: unknown) => ({ operating_market: market, settings: { stripe: stripeV2, shipping } })
const product = (shop: ReturnType<typeof ownerShopFacts>) => listingReadiness({ listingType: 'product', deliveryMode: 'carrier', shop, priced: true })

test('a US shop with Stripe sells online with nothing else set up: checkout always offers the maker\'s own carrier', async () => {
  expect(product(ownerShopFacts(meta('us')))).toEqual({ mode: 'online' })
  expect(product(publicShopFacts({ settings: { stripe: stripeV2 } }, 'us'))).toEqual({ mode: 'online' })
  // Mexico is unchanged: the same facts still lack a way to deliver.
  expect(product(ownerShopFacts(meta('mx')))).toEqual({ mode: 'catalog', missing: ['delivery'] })
  expect(product(publicShopFacts({ settings: { stripe: stripeV2 } }, 'mx'))).toEqual({ mode: 'catalog', missing: ['delivery'] })
  // And a US shop still needs to be able to collect.
  expect(listingReadiness({ listingType: 'product', deliveryMode: 'carrier', shop: ownerShopFacts({ operating_market: 'us', settings: {} }), priced: true })).toEqual({ mode: 'catalog', missing: ['payment'] })
  // Offers ask the same rule through another door.
  const facts = { productSaleFacts: async () => ({ deliveryMode: null, priced: true }) }
  expect(await offerCanProceed({ slug: 's', productId: 'p', listingType: 'product' }, { sellerMetadata: async () => meta('us'), ...facts })).toBe('yes')
  expect(await offerCanProceed({ slug: 's', productId: 'p', listingType: 'product' }, { sellerMetadata: async () => meta('mx'), ...facts })).toBe('no')
})

test('the setup guide does not ask a US shop to set up shipping', () => {
  const row = (operating_market: string) => ({ id: '1', slug: 's', name: 'S', description: null, metadata: { operating_market, settings: {} } }) as unknown as Parameters<typeof computeShopCompletion>[0]
  expect(computeShopCompletion(row('us')).envios).toBe(true)
  expect(computeShopCompletion(row('mx')).envios).toBe(false)
})

test('the rail hides what only a Mexican shop can use, and changes nothing in Mexico', () => {
  const keys = (groups: ReadonlyArray<{ entries: ReadonlyArray<{ key: string }> }>) => groups.flatMap((g) => g.entries.map((e) => e.key))
  const mexican = ['vender', 'cobros', 'mercadolibre', 'sorteos', 'plan', 'suscripcion', 'suscripciones', 'contenido']
  for (const tree of [SELLER_NAV, SELLER_NAV_MOBILE_OVERFLOW_GROUPS]) {
    expect(filterNavByMarket(tree as typeof SELLER_NAV, 'mx')).toBe(tree)
    const us = keys(filterNavByMarket(tree as typeof SELLER_NAV, 'us'))
    for (const key of mexican) { expect(keys(tree)).toContain(key); expect(us).not.toContain(key) }
    expect(us).toContain('importar')
  }
  // The phone's primary bar is not market-filtered, so it may never hold one of them.
  for (const entry of SELLER_NAV_MOBILE_PRIMARY) expect(entry.mxOnly).toBeUndefined()
})

test('copy is collected wherever it hides: switch labels, form errors, helpers; never keys, paths or prompts', () => {
  const found = spanishCopyCandidates(`
    import x from '@/lib/para-que'
    const a = <Toggle label="Teléfono de la tienda" description={on ? 'Se ve en tu tienda' : 'No se ve'} />
    errs.title = 'El título debe tener al menos 5 caracteres.'
    function why(n) { return \`Faltan \${n} fotos para publicar\` }
    const q = { 'la clave de la tienda': 1, cols: 'id, title, status', href: '/shop/manage/para', css: 'flex items-center gap-2' }
    const prompt = \`Arma la tienda\\ncon estos datos\`
  `, 'x.tsx')
  expect(found).toEqual(['El título debe tener al menos 5 caracteres.', 'Faltan {0} fotos para publicar', 'No se ve', 'Se ve en tu tienda', 'Teléfono de la tienda'])
  for (const no of ['text-sm font-medium', 'https://cal.com/docs', 'id, seller_id, clerk_user_id', 'Stripe Connect', '/us/l']) expect(readsAsSpanish(no)).toBe(false)
})

test('a plural whose ending is empty is translated too («1 producto», not only «2 productos»)', () => {
  const t = createSellerCopyTransform([{ key: 'k', source: 'Catálogo · {0} producto{1}' }], { k: 'Catalog · {0} product{1}' })
  expect(t('Catálogo · 1 producto', 'en')).toBe('Catalog · 1 product')
  expect(t('Catálogo · 12 productos', 'en')).toBe('Catalog · 12 products')
  expect(t('Catálogo · 1 producto', 'es')).toBe('Catálogo · 1 producto')
})

/**
 * Long Spanish left as it is on purpose, because no dashboard screen shows it: prompts a merchant copies to their own AI,
 * instructions to our model (one per kind of business), prefilled emails, the catalog template's sample rows, and a
 * Telegram message. Anything else long and identical is a phrase nobody translated.
 */
const NOT_ON_SCREEN = /^(?:mailto:|💸|Dame |Ayúdame |Responde y genera|Emit ONE|al español\.|inglés, portugués|notas\) en el mismo)|https?:\/\/|^(?:Vende|Renta|Hace)\b.*: cada ejemplo|^(?:Refacciones|Bicicleta|Principiantes|Seminueva|La refacción)/

test('every collected phrase has English, and no English still reads as Spanish', () => {
  const copy = en.sellerCopy
  const sample: string[] = []
  for (const { key, source } of population.entries) {
    expect(copy[key], source).toBeTruthy()
    if (copy[key] === source && source.length > 40 && readsAsSpanish(source) && !NOT_ON_SCREEN.test(source)) sample.push(source)
  }
  expect(sample).toEqual([])
})

test('money labels follow the order, and a peso-only coupon is not offered to a dollar shop', () => {
  const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  expect(src('app/(shell)/shop/manage/orders/[id]/OrderDetail.tsx')).not.toMatch(/\(MXN\)/)
  expect(src('app/(shell)/shop/manage/promotions/PromotionsClient.tsx')).toContain("fmt.currency === 'MXN' ? <option value=\"fixed\">")
})

test('no link in the seller portal leaves the country to a default', () => {
  const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  for (const file of population.direct.filter((f: string) => f.startsWith('app/(shell)/') && !f.includes('/print/'))) {
    for (const call of src(file).match(/\b(?:shopUrlFor|listingUrlFor)\((?:[^()]|\([^()]*\))*\)/g) ?? []) {
      expect(call.split(',').length, `${file}: ${call}`).toBe(3)
    }
  }
})
