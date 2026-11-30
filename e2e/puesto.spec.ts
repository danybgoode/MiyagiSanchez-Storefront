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
  liveFromStatusCounts,
  marketplaceText,
  presetFor,
  puestoDescription,
  puestoName,
  puestoRow,
  validatePuestoListing,
  whatsappShareUrl,
} from '../lib/puesto'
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

test.describe('the listing the photo became', () => {
  const OWN = 'https://images.miyagisanchez.com'
  const base = { title: '40 sillas plegables blancas', description: 'Sillas en buen estado.', category: 'hogar', mode: 'rentar', price: 15, delivery: { meetPoint: 'Metro Insurgentes' }, imageUrl: `${OWN}/p2s/dev/abc.jpg` }

  test('a valid rental passes, with the period defaulting to the day', () => {
    const v = validatePuestoListing(base, OWN)
    expect(v.ok).toBe(true)
    if (v.ok) expect(v.listing.ratePeriod).toBe('dia')
  })

  test('the $1 the ads make fun of is refused, and so is a missing delivery', () => {
    expect(validatePuestoListing({ ...base, price: 1 }, OWN)).toMatchObject({ ok: false, field: 'price' })
    expect(validatePuestoListing({ ...base, delivery: {} }, OWN)).toMatchObject({ ok: false, field: 'delivery' })
  })

  test('a photo must be ours — a stranger’s link, or a look-alike host, is refused', () => {
    expect(validatePuestoListing({ ...base, imageUrl: 'https://evil.example/x.jpg' }, OWN)).toMatchObject({ ok: false, field: 'imageUrl' })
    expect(validatePuestoListing({ ...base, imageUrl: `${OWN}.evil.example/x.jpg` }, OWN)).toMatchObject({ ok: false, field: 'imageUrl' })
    expect(validatePuestoListing({ ...base, imageUrl: `${OWN}/x.jpg` }, null)).toMatchObject({ ok: false, field: 'imageUrl' })
  })

  test('a bad category or mode is refused, not guessed', () => {
    expect(validatePuestoListing({ ...base, category: 'nope' }, OWN)).toMatchObject({ ok: false, field: 'category' })
    expect(validatePuestoListing({ ...base, mode: 'swap' }, OWN)).toMatchObject({ ok: false, field: 'mode' })
  })

  test('a rental becomes a `rental` listing with its rate period', () => {
    const v = validatePuestoListing(base, OWN)
    if (!v.ok) throw new Error('expected valid')
    const { row, metadata } = puestoRow(v.listing)
    expect(row.listing_type).toBe('rental')
    expect(row.attrs).toEqual({ rate_period: 'dia' })
    expect(metadata).toMatchObject({ source: 'puesto', puesto_mode: 'rentar', meet_point: 'Metro Insurgentes' })
    expect(row.description).toContain('$15 por día')
  })

  test('made-to-order is a product marked «desde», with its making time', () => {
    const v = validatePuestoListing({ ...base, mode: 'pedido', price: 180, leadDays: 3, category: 'creatividad' }, OWN)
    if (!v.ok) throw new Error('expected valid')
    const { row, metadata } = puestoRow(v.listing)
    expect(row.listing_type).toBe('product')
    expect(metadata).toMatchObject({ price_mode: 'desde', lead_days: 3 })
    expect(puestoDescription(v.listing)).toContain('Precio desde $180 · listo en 3 días')
  })

  test('a sale is a used item, quantity one', () => {
    const v = validatePuestoListing({ ...base, mode: 'vender', price: 1200, delivery: { ship: true } }, OWN)
    if (!v.ok) throw new Error('expected valid')
    const { row } = puestoRow(v.listing)
    expect(row).toMatchObject({ listing_type: 'product', condition: 'good', quantity: 1 })
    expect(row.description).toContain('Entrega: envío.')
  })
})

test.describe('the name and the share screen', () => {
  test('«El Puesto de Lupita», and a plain name when there is nothing usable', () => {
    expect(puestoName('Lupita María')).toBe('El Puesto de Lupita')
    expect(puestoName('')).toBe('Mi Puesto')
    expect(puestoName('<script>')).toBe('El Puesto de script')
    expect(puestoName('x')).toBe('Mi Puesto')
  })

  test('the Marketplace text carries the price the way the listing says it, and the link', () => {
    const t = marketplaceText({ title: 'Piñatas', price: 180, mode: 'pedido' }, 'https://miyagisanchez.com/s/lupita')
    expect(t).toContain('Desde $180')
    expect(t.endsWith('https://miyagisanchez.com/s/lupita')).toBe(true)
  })

  test('the WhatsApp link encodes the text', () => {
    expect(whatsappShareUrl('a b&c')).toBe('https://wa.me/?text=a%20b%26c')
  })
})

test.describe('what Meta hears from the Puesto', () => {
  test('the photo is a Lead and the FIRST listing is the registration campaigns optimise for', () => {
    expect(metaPixelCallFor('puesto_photo_read')).toEqual(['track', 'Lead'])
    expect(metaPixelCallFor('puesto_first_listing')).toEqual(['track', 'CompleteRegistration'])
    expect(metaPixelCallFor('puesto_listing_published')).toEqual(['trackCustom', 'PuestoListing'])
  })
})
