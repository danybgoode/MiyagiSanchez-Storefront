import { expect, test } from '@playwright/test'
import {
  PLAN_PUESTO_KEY,
  NEGOCIO_TRIAL_KEY,
  PLAN_LEGACY_KEY,
  buildPlanPuesto,
  canStartTrial,
  derivePlan,
  derivePlanFromMetadata,
  hasPuestoMarker,
  planOpensCustomDomain,
  planOpensMlSync,
} from '../lib/plan'
import { allowanceFor } from '../lib/plan-allowances'
import { decidePlanPause } from '../lib/plan-pause'
import {
  CARD_PRESETS,
  PUESTO_LISTING_CAP,
  decidePuestoCap,
  examplesFor,
  liveFromStatusCounts,
  marketplaceText,
  presetFor,
  puestoListingUrl,
  puestoUrl,
  puestoRow,
  validatePuestoListing,
} from '../lib/puesto'
import { readPlanHintValue } from '../lib/prompt-to-shop/plan-hint'
import { metaPixelCallFor } from '../lib/meta-pixel'

/**
 * The free Puesto (epic puesto-tier, 2026-11-30). Pure: the plan state, its limits, the card presets the ads link to,
 * the listing the review screen publishes, and the sharing text.
 */

const NOW = new Date('2026-12-05T12:00:00Z')
const noSubs = { hasActiveSubscription: false, hasActiveTiendaSubscription: false }
const puestoMeta = { [PLAN_PUESTO_KEY]: buildPlanPuesto(NOW) }

test.describe('the plan — a Puesto is its own plan and is never paused', () => {
  test('a shop with only the Puesto marker is `puesto`, not `unpaid`', () => {
    expect(derivePlanFromMetadata(puestoMeta, noSubs, NOW)).toEqual({ plan: 'puesto', reason: 'puesto', endsAt: null })
    expect(derivePlanFromMetadata({}, noSubs, NOW)).toEqual({ plan: 'unpaid', reason: 'unpaid', endsAt: null })
  })

  test('every paid plan, a live trial and legacy Gratis outrank the Puesto', () => {
    const tienda = derivePlanFromMetadata(puestoMeta, { hasActiveSubscription: false, hasActiveTiendaSubscription: true }, NOW)
    expect(tienda.plan).toBe('tienda')
    const negocio = derivePlanFromMetadata(puestoMeta, { hasActiveSubscription: true, hasActiveTiendaSubscription: false }, NOW)
    expect(negocio.plan).toBe('negocio')
    const trial = derivePlanFromMetadata({ ...puestoMeta, [NEGOCIO_TRIAL_KEY]: { started_at: '2026-12-01T00:00:00.000Z', expires_at: '2027-03-01T00:00:00.000Z' } }, noSubs, NOW)
    expect(trial.plan).toBe('trial')
    const legacy = derivePlanFromMetadata({ ...puestoMeta, [PLAN_LEGACY_KEY]: { marked_at: '2026-11-11T00:00:00.000Z' } }, noSubs, NOW)
    expect(legacy.plan).toBe('gratis')
  })

  test('a lookup that failed is still `unavailable`, never a confident Puesto', () => {
    expect(derivePlanFromMetadata(puestoMeta, { ...noSubs, hasActiveTiendaSubscription: undefined, tiendaSubscriptionUnavailable: true }, NOW).reason).toBe('unavailable')
  })

  test('a damaged marker still counts — a Puesto must not be paused over a bad value', () => {
    expect(hasPuestoMarker({ [PLAN_PUESTO_KEY]: 'garbage' })).toBe(true)
    expect(hasPuestoMarker({ [PLAN_PUESTO_KEY]: null })).toBe(false)
    expect(hasPuestoMarker({})).toBe(false)
    expect(hasPuestoMarker(null)).toBe(false)
  })

  test('derivePlan without the flag reads no marker (the metadata path always passes it)', () => {
    expect(derivePlan({ grant: null, trial: null, tiendaGrant: null, legacy: 'absent', ...noSubs, now: NOW }).plan).toBe('unpaid')
    expect(derivePlan({ grant: null, trial: null, tiendaGrant: null, legacy: 'absent', ...noSubs, puesto: true, now: NOW }).plan).toBe('puesto')
  })

  test('the pause job leaves a Puesto alone', () => {
    const plan = derivePlanFromMetadata(puestoMeta, noSubs, NOW)
    const shop = { id: 'shop_1', slug: 'el-puesto-de-lupita', clerk_user_id: 'user_1', metadata: puestoMeta } as unknown as Parameters<typeof decidePlanPause>[0]
    expect(decidePlanPause(shop, plan, 'absent', NOW, 'mx')).toEqual({ action: 'leave', why: 'has_plan' })
  })

  test('the panel never hands a Puesto the 90-day trial', () => {
    expect(canStartTrial(puestoMeta)).toBe(false)
    expect(canStartTrial({})).toBe(true)
  })

  test('the Puesto opens no paid item, and gets 30 answers and 10 photos', () => {
    const plan = { plan: 'puesto' as const, reason: 'puesto' as const, endsAt: null }
    expect(planOpensCustomDomain(plan)).toBe(false)
    expect(planOpensMlSync(plan)).toBe(false)
    expect(allowanceFor('puesto')).toEqual({ chatAnswersPerMonth: 30, photosPerMonth: 10 })
  })
})

test.describe('the cap — 15 live listings', () => {
  test('the 15th is allowed, the 16th is the Tienda prompt', () => {
    expect(PUESTO_LISTING_CAP).toBe(15)
    expect(decidePuestoCap(14)).toEqual({ allowed: true, live: 14 })
    expect(decidePuestoCap(15)).toEqual({ allowed: false, live: 15, code: 'puesto_full' })
    expect(decidePuestoCap(0, 16).allowed).toBe(false)
    expect(decidePuestoCap(-3)).toEqual({ allowed: true, live: 0 })
  })

  test('live = active in stock + made to order; sold out, paused and drafts free a place; bad counts are unknown, not zero', () => {
    expect(liveFromStatusCounts({ activo: 12, agotado: 4, borrador: 2, pausado: 1, sobre_pedido: 3 })).toBe(15)
    expect(liveFromStatusCounts({ activo: 2 })).toBe(2)
    expect(liveFromStatusCounts(null)).toBeNull()
    expect(liveFromStatusCounts({ activo: 'x' })).toBeNull()
  })
})

test.describe('the cards the ads link to', () => {
  test('a known card presets its sign; an unknown or hostile one falls back to «Pásele, güerita»', () => {
    expect(presetFor('f-cuarenta').preset.mode).toBe('rentar')
    expect(presetFor('F-INBOX').preset.mode).toBe('pedido')
    for (const bad of [null, '', 'nope', 'constructor', '__proto__', 'toString']) expect(presetFor(bad).id).toBe('f-pasele')
  })

  test('«¿Sigue disponible?» is word for word what Daniel approved', () => {
    expect(CARD_PRESETS['f-sigue']).toMatchObject({ t1: '¿Sigue disponible?', t2: '(ya no tienes que contestar eso)', unit: 'chat que contesta por ti' })
  })

  test('every card has three lines and a valid mode', () => {
    for (const [id, p] of Object.entries(CARD_PRESETS)) {
      expect(p.ticks, id).toHaveLength(3)
      expect(['vender', 'rentar', 'pedido'], id).toContain(p.mode)
    }
  })
})

test.describe('v2 — the builder front door', () => {
  test('rental cards show rental sentences, made-to-order cards show orders, sports cards show sports', () => {
    expect(examplesFor(CARD_PRESETS['f-cuarenta'])[0].text).toMatch(/^Rento /)
    expect(examplesFor(CARD_PRESETS['f-inbox'])[0].text).toMatch(/sobre pedido/)
    expect(examplesFor(CARD_PRESETS['f-caminadora'])[0].text).toMatch(/caminadora/)
    expect(examplesFor(CARD_PRESETS['f-nolopones'])[0].label).toBe('Ropa')
    for (const p of Object.values(CARD_PRESETS)) expect(examplesFor(p).length).toBeGreaterThanOrEqual(3)
  })

  test('six one-tap examples per card; the offers cards show haggled things WITH a real price; labels never repeat on a card', () => {
    for (const [id, p] of Object.entries(CARD_PRESETS)) {
      const ex = examplesFor(p)
      expect(ex.length, id).toBe(6)
      expect(new Set(ex.map((e) => e.label)).size, id).toBe(6)
      for (const e of ex) expect(e.text.length, `${id} ${e.label}`).toBeLessThanOrEqual(500)
    }
    for (const id of ['f-dolar', 'f-menos', 'f-fia']) for (const e of examplesFor(CARD_PRESETS[id])) expect(e.text, `${id} ${e.label}`).toMatch(/\$\d[\d,]* .*ofertas/)
    for (const e of examplesFor(CARD_PRESETS['f-urge'])) expect(e.text).toMatch(/^Rento /)
    for (const e of examplesFor(CARD_PRESETS['f-inbox'])) expect(e.text).toMatch(/pedido/)
  })

  test('the plan hint is only ever «puesto» — anything else is no hint', () => {
    expect(readPlanHintValue('puesto')).toBe('puesto')
    for (const bad of ['tienda', 'negocio', 'PUESTO', '', null, undefined, 1, {}]) expect(readPlanHintValue(bad)).toBeNull()
  })
})

test.describe('v3 — the ad the preview publishes', () => {
  const OWN = 'https://images.miyagisanchez.com'
  const base = { title: '40 sillas plegables blancas', description: 'Sillas en buen estado.', category: 'hogar', mode: 'rentar', price: 15, delivery: { ship: false }, imageUrl: `${OWN}/p2s/dev/abc.jpg` }

  test('no delivery question is required any more; the $1 is still refused', () => {
    expect(validatePuestoListing(base, OWN).ok).toBe(true)
    expect(validatePuestoListing({ ...base, delivery: undefined }, OWN).ok).toBe(true)
    expect(validatePuestoListing({ ...base, price: 1 }, OWN)).toMatchObject({ ok: false, field: 'price' })
  })

  test('a photo must be ours — a stranger’s link or a look-alike host is refused', () => {
    expect(validatePuestoListing({ ...base, imageUrl: 'https://evil.example/x.jpg' }, OWN)).toMatchObject({ ok: false, field: 'imageUrl' })
    expect(validatePuestoListing({ ...base, imageUrl: `${OWN}.evil.example/x.jpg` }, OWN)).toMatchObject({ ok: false, field: 'imageUrl' })
  })

  test('a rental publishes as a rental with its period; made to order as «desde»', () => {
    const r = validatePuestoListing(base, OWN); if (!r.ok) throw new Error('valid')
    expect(puestoRow(r.listing).row).toMatchObject({ listing_type: 'rental', attrs: { rate_period: 'dia' } })
    const o = validatePuestoListing({ ...base, mode: 'pedido', price: 180 }, OWN); if (!o.ok) throw new Error('valid')
    expect(puestoRow(o.listing).metadata).toMatchObject({ price_mode: 'desde' })
  })

  test('the Marketplace text carries the price as the ad says it, and the link', () => {
    expect(marketplaceText({ title: 'Sillas', price: 15, mode: 'rentar', ratePeriod: 'dia' }, 'https://x/s/y')).toContain('$15 por día')
  })
})

test.describe('what Meta hears from the Puesto', () => {
  test('the photo is a Lead and the FIRST listing is the registration campaigns optimise for', () => {
    expect(metaPixelCallFor('puesto_photo_read')).toEqual(['track', 'Lead'])
    expect(metaPixelCallFor('puesto_first_listing')).toEqual(['track', 'CompleteRegistration'])
    expect(metaPixelCallFor('puesto_listing_published')).toEqual(['trackCustom', 'PuestoListing'])
  })
})

test.describe('v4 — the done screen shares the LISTING, not the shop (Daniel 2026-11-30)', () => {
  const ID = 'prod_01M04EAD36YAZFD3EJMXC456QQ'

  test('the listing link is the marketplace product page; the Puesto link stays the shop', () => {
    expect(puestoListingUrl('https://miyagisanchez.com/', ID)).toBe(`https://miyagisanchez.com/mx/l/${ID}`)
    expect(puestoUrl('https://miyagisanchez.com', 'bicis-coyoacan')).toBe('https://miyagisanchez.com/s/bicis-coyoacan')
  })

  test('an id that is not a product id is no link at all — never a shared URL built from junk', () => {
    for (const bad of [undefined, null, '', 'prod_', 'prod_short', '../admin', `${ID}?x=1`, 42]) expect(puestoListingUrl('https://miyagisanchez.com', bad)).toBeNull()
  })

  test('the WhatsApp/Marketplace text carries the listing link', () => {
    const url = puestoListingUrl('https://miyagisanchez.com', ID)!
    expect(marketplaceText({ title: 'Bici R26', price: 2800, mode: 'vender' }, url).endsWith(`\n${url}`)).toBe(true)
  })
})
