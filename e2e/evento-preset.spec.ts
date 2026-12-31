import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EVENTO_TIPO, eventoErrors, isEventoTipo, parseEventoPriceCents } from '../lib/evento-preset'
import { rosterFromOrders } from '../lib/event-roster'
import type { EventTicket } from '../lib/event-ticket-state'
import { ZERO_TOTAL_CHECKOUT_MESSAGE, CART_TOTAL_UNVERIFIED_MESSAGE, zeroTotalDecision, zeroTotalRefusal } from '../lib/checkout-zero'
import { createQuantityForBackend, seatsForWrite } from '../lib/event-seats'
import {
  SELLER_NAV, SELLER_NAV_MOBILE_OVERFLOW_GROUPS, SELLER_UNLISTED_SECTIONS, activeSellerNavHref, sellerBreadcrumbTrail,
} from '../lib/seller-nav'

/**
 * merchant-panel-gaps S2.1 — «Evento» is one wizard choice, always with a price.
 * Pure seams + source guards for the wiring that cannot run without Clerk/Supabase/Medusa.
 */
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8')
const FULL = { event_date: '2026-12-01', event_time: '20:30', venue_name: 'Teatro Pequeño' }

test.describe('evento · wizard preset → payload', () => {
  test('?tipo=evento preselects the preset; anything else does not', () => {
    expect(EVENTO_TIPO).toBe('evento')
    expect(isEventoTipo('evento')).toBe(true)
    expect(isEventoTipo(['Evento'])).toBe(true)
    expect(isEventoTipo('servicio')).toBe(false)
    expect(isEventoTipo(undefined)).toBe(false)
  })

  test('the preset is a service listing — never a new listing_type', () => {
    const wizard = read('app/(shell)/sell/SellWizard.tsx')
    // choosing Evento sets the service type and the preset flag together
    expect(wizard).toMatch(/setEvento\(true\)\s*\n\s*setListingType\('service'\)/)
    const page = read('app/(shell)/sell/page.tsx')
    expect(page).toContain('isEventoTipo(params.tipo)')
    expect(page).toContain('initialEvento=')
  })

  test('price: more than $0; zero, blank, negative and junk are refused', () => {
    expect(parseEventoPriceCents('0')).toBeNull()
    expect(parseEventoPriceCents('0.00')).toBeNull()
    expect(parseEventoPriceCents('250')).toBe(25000)
    expect(parseEventoPriceCents('1,250.50')).toBe(125050)
    expect(parseEventoPriceCents('')).toBeNull()
    expect(parseEventoPriceCents('-5')).toBeNull()
    expect(parseEventoPriceCents('abc')).toBeNull()
  })

  test('required: date, time, venue, seats and a price', () => {
    expect(eventoErrors({ attrs: FULL, seatsRaw: '40', priceRaw: '150' })).toEqual({})
    expect(eventoErrors({ attrs: FULL, seatsRaw: '5', priceRaw: '0' }).price).toMatch(/mayor a \$0/)
    // the same rule on the server, for a caller that skips the wizard
    expect(read('app/api/sell/create/route.ts')).toContain('hasEventBlock(body.listing.attrs) && body.listing.price_cents === 0')
    const none = eventoErrors({ attrs: {}, seatsRaw: '', priceRaw: '' })
    expect(Object.keys(none).sort()).toEqual(['event_date', 'event_time', 'price', 'seats', 'venue_name'])
    expect(eventoErrors({ attrs: FULL, seatsRaw: '0', priceRaw: '10' }).seats).toMatch(/al menos 1/)
    // seats are never silently capped: above 100,000 is refused out loud
    expect(eventoErrors({ attrs: FULL, seatsRaw: '100000', priceRaw: '10' })).toEqual({})
    expect(eventoErrors({ attrs: FULL, seatsRaw: '100001', priceRaw: '10' }).seats).toMatch(/100,000/)
    expect(read('app/api/sell/create/route.ts')).toContain('body.listing.quantity > MAX_EVENT_SEATS')
    expect(eventoErrors({ attrs: { ...FULL, event_time: '  ' }, seatsRaw: '3', priceRaw: '10' }).event_time).toBeTruthy()
  })

  test('the payload of a paid Evento carries its seats as quantity (Medusa tracks them, S1.1)', () => {
    const seats = seatsForWrite({ listingType: 'service', attrs: FULL, seatsRaw: '40' })
    expect(seats).toEqual({ ok: true, quantity: 40 })
    expect(createQuantityForBackend({ listing_type: 'service', attrs: FULL, quantity: 40 })).toBe(40)
  })
})

test.describe('evento · who bought a ticket', () => {
  const ticket = (over: Partial<EventTicket>) => ({
    token: 'tkt_1', source: 'paid', state: 'issued', event_id: null, product_id: 'prod_a',
    attendee_name: null, attendee_email: null, issued_at: '2026-12-01T00:00:00Z', ...over,
  } as unknown as EventTicket)

  test('the list holds this event\'s tickets only, named after the buyer when the ticket has no name', () => {
    const rows = rosterFromOrders([
      { id: 'o1', buyer_name: 'Ana', buyer_email: 'ana@example.com', event_tickets: [ticket({}), ticket({ token: 'tkt_2', attendee_name: 'Beto', state: 'redeemed' })] },
      { id: 'o2', buyer_name: 'Caro', event_tickets: [ticket({ token: 'tkt_3', product_id: 'prod_b' })] },
      { id: 'o3', event_tickets: null },
    ], 'prod_a')
    expect(rows.map((r) => [r.ticket_token, r.attendee_name, r.state])).toEqual([['tkt_1', 'Ana', 'issued'], ['tkt_2', 'Beto', 'redeemed']])
  })

  test('it reads the real orders, never the Supabase copy, and an unreadable list is not an empty one', () => {
    expect(read('lib/paid-event-tickets.ts')).not.toContain('marketplace_orders')
    expect(read('lib/paid-event-tickets.ts')).toContain('/store/sellers/me/orders')
    expect(read('app/api/sell/events/[id]/roster/route.ts')).toContain('status: 502')
  })
})

test.describe('evento · Eventos leaves the nav, the roster stays', () => {
  test('no rail entry and no «Más» entry points at /shop/manage/eventos', () => {
    const hrefs = SELLER_NAV.flatMap((g) => g.entries.map((e) => e.href))
    expect(hrefs).not.toContain('/shop/manage/eventos')
    expect(SELLER_NAV.flatMap((g) => g.entries.map((e) => e.key))).not.toContain('eventos')
    const overflow = SELLER_NAV_MOBILE_OVERFLOW_GROUPS.flatMap((g) => g.entries.map((e) => e.href))
    expect(overflow).not.toContain('/shop/manage/eventos')
  })

  test('the roster page still resolves: the rail highlights the catalog and the breadcrumb says Eventos', () => {
    expect(SELLER_UNLISTED_SECTIONS.map((s) => s.href)).toContain('/shop/manage/eventos')
    expect(activeSellerNavHref('/shop/manage/eventos')).toBe('/shop/manage/catalogo')
    expect(activeSellerNavHref('/shop/manage/eventos/abc')).toBe('/shop/manage/catalogo')
    expect(sellerBreadcrumbTrail('/shop/manage/eventos/abc', [{ label: 'Obra', href: null }])).toEqual([
      { label: 'Resumen', href: '/shop/manage' },
      { label: 'Eventos', href: '/shop/manage/eventos' },
      { label: 'Obra', href: null },
    ])
  })

  test('every event in the catalog links its ticket list', () => {
    expect(read('app/(shell)/shop/manage/catalogo/CatalogTable.tsx')).toContain('data-testid="event-roster-link"')
    expect(read('app/(shell)/shop/manage/catalogo/CatalogTable.tsx')).toContain('`/shop/manage/eventos/${listing.id}`')
  })
})

test.describe('evento · the event block uses design tokens', () => {
  test('no raw purple utility classes remain in the event block', () => {
    const attrs = read('app/(shell)/sell/AttrsSection.tsx')
    expect(attrs).not.toMatch(/purple-\d/)
    expect(attrs).toContain('border-[var(--info)] bg-[var(--info-soft)]')
  })
})

test.describe('a crafted /api/checkout/start cannot buy a $0 cart (review #491)', () => {
  test('zeroTotalDecision refuses 0, allows priced carts, reports unreadable as unknown, and takes no caller exemptions', () => {
    expect(zeroTotalDecision({ subtotal: 0 })).toBe('refuse')
    expect(zeroTotalDecision({ subtotal: 15000 })).toBe('allow')
    expect(zeroTotalDecision({ subtotal: undefined })).toBe('unknown')
    // codex security review #491: a crafted `support: {}` must not skip the guard.
    expect(zeroTotalDecision({ subtotal: 0, exempt: { support: true } } as unknown as { subtotal: unknown })).toBe('refuse')
    const cart = readFileSync(join(import.meta.dirname, '..', 'lib/cart.ts'), 'utf8')
    expect(cart).toContain('zeroTotalDecision({ subtotal, lineUnitPrices })')
    // codex review #491: a $0 line next to a paid line is refused; an unreadable line is unknown.
    expect(zeroTotalDecision({ subtotal: 15000, lineUnitPrices: [15000, 0] })).toBe('refuse')
    expect(zeroTotalDecision({ subtotal: 15000, lineUnitPrices: [15000, undefined] })).toBe('unknown')
    expect(zeroTotalDecision({ subtotal: 15000, lineUnitPrices: [15000] })).toBe('allow')
  })

  test('an unreadable total is refused, never waved through', () => {
    expect(ZERO_TOTAL_CHECKOUT_MESSAGE).toMatch(/precio/)
    // fail CLOSED: an unreadable subtotal is refused with a retryable message, never waved through
    expect(zeroTotalRefusal('unknown')).toBe('No pudimos confirmar el total del carrito. Intenta de nuevo.')
    expect(zeroTotalRefusal('unknown')).toBe(CART_TOTAL_UNVERIFIED_MESSAGE)
    expect(zeroTotalRefusal('refuse')).toBe(ZERO_TOTAL_CHECKOUT_MESSAGE)
    expect(zeroTotalRefusal('allow')).toBeNull()
  })
  test('startCheckout asks it after the lines are added and BEFORE start-checkout', () => {
    const cart = read('lib/cart.ts')
    const fn = cart.slice(cart.indexOf('export async function startCheckout'))
    const guard = fn.indexOf('zeroTotalDecision(')
    expect(guard).toBeGreaterThan(fn.indexOf('items: resolvedLines.map('))
    expect(guard).toBeLessThan(fn.indexOf('/start-checkout'))
    expect(fn).toContain('const refusal = zeroTotalRefusal(decision)')
    expect(fn).toContain('if (refusal) throw new Error(refusal)')
    expect(fn).not.toContain('guard skipped')
  })
})
