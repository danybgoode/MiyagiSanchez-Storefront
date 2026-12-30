import { expect, test } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { countOrdersToPrepare } from '../lib/pending-orders-count'

test.describe('orders live in Medusa, and only there', () => {
  test('the seller badge counts paid orders not sent yet, not unpaid or finished ones', () => {
    const statuses = ['paid', 'processing', 'pending_payment', 'shipped', 'delivered', 'completed', 'refunded', null]
    expect(countOrdersToPrepare(statuses.map((status) => ({ status })))).toBe(2)
    expect(countOrdersToPrepare([])).toBe(0)
  })

  test('nothing reads or writes the old Supabase order copy', () => {
    // The buyer trust score still counts it (always zero) until the backend offers that number.
    const allowed = new Set(['lib/ucp/identity.ts'])
    const files = ['app', 'lib'].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`))
    expect(files.length).toBeGreaterThan(500)
    const users = files.filter((f) => /from\(\s*'marketplace_(orders|shipments|return_requests)'/.test(readFileSync(f, 'utf8')))
    expect(users.filter((f) => !allowed.has(f))).toEqual([])
  })

  test('a buyer confirms receipt through the buyer address, never the seller one', () => {
    const page = readFileSync('app/(shell)/account/orders/[id]/OrderTrackingClient.tsx', 'utf8')
    expect(page).toContain("fetch(`/api/orders/${order.id}/confirm-delivery`, { method: 'POST' })")
    expect(page).not.toMatch(/fetch\(`\/api\/orders\/\$\{order\.id\}`/)
  })
})
