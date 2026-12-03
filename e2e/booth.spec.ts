import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { canStartTrial, derivePlanFromMetadata, isUsShop, planShowsBadge, NEGOCIO_TRIAL_KEY, PLAN_LEGACY_KEY } from '../lib/plan'
import { allowanceFor } from '../lib/plan-allowances'
import { decideNegocioCheckout, decideTiendaCheckout } from '../lib/negocio-checkout-rules'
import { negocioPageView } from '../lib/negocio-page'
import { planAgentView } from '../lib/plan-agent'

// us-board S2.2 / S2.4 — the free US Booth: every US shop, unlimited items, the lower AI amounts, never a trial.

const NOW = new Date('2026-12-10T12:00:00Z')
const NONE = { hasActiveSubscription: false, hasActiveTiendaSubscription: false }
const US = { operating_market: 'us' }
const liveTrial = { started_at: '2026-12-01T00:00:00Z', expires_at: '2027-03-01T00:00:00Z' }

test('a US shop is a Booth by its market alone: new, legacy, stamped with Mexico\'s trial, or when a lookup fails', () => {
  for (const meta of [US, { ...US, [PLAN_LEGACY_KEY]: { marked_at: '2026-11-11T00:00:00Z' } }, { ...US, [NEGOCIO_TRIAL_KEY]: liveTrial }]) {
    expect(derivePlanFromMetadata(meta, NONE, NOW)).toEqual({ plan: 'booth', reason: 'booth', endsAt: null })
  }
  expect(derivePlanFromMetadata(US, { hasActiveSubscription: undefined, subscriptionUnavailable: true, hasActiveTiendaSubscription: undefined }, NOW).plan).toBe('booth')
})

test('Mexico is untouched: the same facts without the US market keep their plans', () => {
  expect(derivePlanFromMetadata({ operating_market: 'mx', [NEGOCIO_TRIAL_KEY]: liveTrial }, NONE, NOW).plan).toBe('trial')
  expect(derivePlanFromMetadata({ operating_market: 'mx' }, NONE, NOW).plan).toBe('unpaid')
  expect(derivePlanFromMetadata({}, NONE, NOW).plan).toBe('unpaid')
  for (const bad of [null, [], 'us', { operating_market: 'US' }]) expect(isUsShop(bad)).toBe(false)
})

test('a US shop never starts the trial; a Mexican one still does', () => {
  expect(canStartTrial(US)).toBe(false)
  expect(canStartTrial({ operating_market: 'mx' })).toBe(true)
})

test('nothing is for sale to a Booth: both checkouts refuse, the page and the agent offer no plan', () => {
  const plan = derivePlanFromMetadata(US, NONE, NOW)
  for (const cadence of ['month', 'year'] as const) {
    expect(decideNegocioCheckout({ cadence, plan })).toMatchObject({ ok: false, status: 409 })
    expect(decideTiendaCheckout({ cadence, plan, negocioSubscription: 'none', tiendaSubscription: 'none' })).toMatchObject({ ok: false, status: 409 })
  }
  expect(negocioPageView(plan, NOW)).toMatchObject({ offers: [], buttons: [], afterTrial: null, pauses: null })
  const view = planAgentView(plan, NOW)
  expect(view.json.can_start).toEqual({ month: false, year: false })
  expect(view.json.can_start_tienda).toEqual({ month: false, year: false })
  expect(view.summary).toContain('unlimited items')
  expect(allowanceFor('booth')).toEqual({ chatAnswersPerMonth: 50, photosPerMonth: 20 })
  expect(planShowsBadge(plan)).toBe(true)
})

test('the welcomes say what was opened: no trial to everyone, no «tienda» to a Puesto, no AI agents first', () => {
  const src = readFileSync('lib/email.ts', 'utf8')
  const body = (name: string) => { const i = src.indexOf(`export async function ${name}(`); return src.slice(i, src.indexOf('\n}\n', i)) }
  expect(body('sendAccountWelcome')).not.toContain('trialLengthLabel')
  const created = body('sendShopCreatedWelcome')
  expect(created).toContain('Your booth ${ctx.shopName} is open')
  expect(created).toContain('Tu Puesto ${ctx.shopName}')
  expect(created.split('sendWithResult')[1]).not.toMatch(/trial|agents|basic shop/i)
  expect(created).not.toMatch(/^\s+p\('.*(AI agents|agentes de IA)/m)
})
