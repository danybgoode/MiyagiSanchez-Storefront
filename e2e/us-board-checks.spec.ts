import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { readEventDetails } from '../lib/event-listing'
import { couponErrorText } from '../lib/coupon-errors'
import { toUcpListing } from '../lib/ucp/schema'
import type { Listing } from '../lib/types'

// us-board S4.2 — what trying the «check first» features on a US shop turned up. Each test is one of them.
const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const event = { id: 'e', title: 'Throw a bowl', listing_type: 'service', price_cents: 4000, currency: 'USD', status: 'active', images: [], tags: [], collections: [],
  metadata: { attrs: { event_date: '2027-01-16', event_time: '19:30', venue_name: 'The Studio' } } } as unknown as Listing

test('a workshop date is in the language of the page, and Mexico reads as before', () => {
  expect(readEventDetails(event, 'en-US')).toMatchObject({ formatted_date: 'Saturday, January 16, 2027' })
  expect(readEventDetails(event, 'en-US')?.formatted_time).toMatch(/^7:30\sPM$/)
  expect(readEventDetails(event)?.formatted_date).toMatch(/^sábado/)
  expect(toUcpListing(event, 'https://x', null, false, 'us').event?.formatted_date).toMatch(/^Saturday/)
  expect(source('app/(shell)/l/[id]/ListingRenderer.tsx')).toContain('readEventDetails(listing, presentation.htmlLang)')
})

test('a US shop is never offered a subscription nobody could pay, and the server refuses one', () => {
  expect(source('app/(shell)/sell/SellWizard.tsx')).toContain("filter(t => t.key !== 'subscription' || currency === 'MXN')")
  const create = source('app/api/sell/create/route.ts')
  const refusal = create.indexOf("if (isSubscription && listingCurrency !== 'MXN')")
  expect(refusal).toBeGreaterThan(0)
  expect(refusal).toBeLessThan(create.indexOf('createSubscriptionPrice('))
})

test('the widget on a maker\'s own site: the browser lets its key through, and the key says which country to read', () => {
  const route = source('app/api/ucp/catalog/[id]/route.ts')
  expect(route).toMatch(/Access-Control-Allow-Headers': '[^']*x-miyagi-embed-key/)
  expect(route).toContain("req.nextUrl.searchParams.get('market') ?? embedMarket ?? null")
  // The AI switch does not close a maker's own widget; another shop's key does not open it either.
  expect(route).toContain('embedSlug !== null && embedSlug === listing?.shop?.slug')
  expect(route).toContain('ownWidget ? hiddenFromUsBoard(code, listing?.shop) : hiddenFromAssistants(code, listing?.shop)')
})

test('a refused discount code says why in the buyer\'s language', () => {
  const refusal = { reason: 'expired', message: 'Este cupón ya expiró.' }
  expect(couponErrorText('en', refusal)).toBe('This code has expired.')
  expect(couponErrorText('es', refusal)).toBe('Este cupón ya expiró.')
  for (const reason of [undefined, 'not_found', 'constructor']) expect(couponErrorText('en', { reason, message: 'Cupón no válido.' })).toBe('That code isn’t valid.')
  expect(couponErrorText('en')).toMatch(/Try again/)
})
