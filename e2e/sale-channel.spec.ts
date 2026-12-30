import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { checkoutChannelOf, orderChannelNote, readSalesPeriod, saleChannelLabel, sumShops } from '../lib/sale-channel'

const row = (channel: string | null, orders: number, amount_cents: number, currency = 'MXN') => ({ channel, currency, orders, amount_cents })
const shop = (id: string, rows: ReturnType<typeof row>[]) => ({ id, name: id, slug: id, unavailable: false, rows })

test.describe('sale channel', () => {
  test('an order that does not say where it was sold is never shown as a marketplace sale', () => {
    for (const c of [null, undefined, '', 'tiktok', 'toString']) expect(saleChannelLabel(c)).toBe('Sin registrar')
    expect(orderChannelNote(null)).toBeNull()
    expect(saleChannelLabel('marketplace')).toBe('Miyagi Sánchez')
  })

  test('channels that already have a badge are not named twice', () => {
    for (const c of ['in_person', 'payment_link', 'mercadolibre']) expect(orderChannelNote(c)).toBeNull()
    expect(orderChannelNote('custom_domain')).toBe('Dominio propio')
  })

  test('a call with no page behind it is an agent', () => {
    expect(checkoutChannelOf('api')).toBe('agent')
    expect(checkoutChannelOf('subdomain')).toBe('subdomain')
  })

  test('all shops together: same channel added, currencies apart', () => {
    expect(sumShops([shop('a', [row('agent', 1, 100), row(null, 1, 5)]), shop('b', [row('agent', 2, 300), row('agent', 1, 50, 'USD')])]))
      .toEqual([row('agent', 3, 400), row('agent', 1, 50, 'USD'), row(null, 1, 5)])
    expect(sumShops([{ id: 'c', name: 'c', slug: 'c', unavailable: true }])).toEqual([])
  })

  test('only the offered periods are read', () => {
    expect(['7', '365', '12', undefined].map(readSalesPeriod)).toEqual([7, 365, 30, 30])
  })

  test('the checkout route names the channel itself, after whatever the browser sent', () => {
    const src = readFileSync(new URL('../app/api/checkout/start/route.ts', import.meta.url), 'utf8')
    expect(src).toMatch(/\{ \.\.\.body,[^}]*channel: checkoutChannelOf\(detectChannel\(req\)\) \}/)
  })

  test('every agent checkout says it is one', () => {
    for (const f of ['app/api/ucp/mcp/route.ts', 'lib/agent-checkout.ts']) {
      const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
      const calls = src.split('await startCheckout({').slice(1)
      expect(calls.length).toBeGreaterThan(0)
      for (const c of calls) expect(c.slice(0, 200)).toContain("channel: 'agent'")
    }
  })
})
