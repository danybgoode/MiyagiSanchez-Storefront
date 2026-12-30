import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { buyerOrderPath, isOrderId, orderKey, orderKeyCookie } from '../lib/order-link'
import { isValidEmail } from '../lib/guest-email'
import { GET } from '../app/(shell)/pedido/[id]/[key]/route'

const KEY = '06dSXzsz51JXm2Bm4r8-pJkpkr05m_ctSNYb1qgwGcI'
const open = (id: string, key: string) => GET(new Request('https://miyagisanchez.com/pedido'), { params: Promise.resolve({ id, key }) })

test.describe('buying without an account', () => {
  test('the private link is the one the backend checks (same fixed example as its order-link spec)', () => {
    expect(orderKey('order_01EXAMPLE', 'sk_test_example')).toBe(KEY)
    expect(orderKey('order_01OTHER', 'sk_test_example')).not.toBe(KEY)
  })

  test('without the secret there is no key, never a guessable one', () => {
    expect(orderKey('order_01EXAMPLE', '')).toBeNull()
  })

  test('a buyer with an account goes to it; one without gets the private link', () => {
    const before = process.env.CLERK_SECRET_KEY
    process.env.CLERK_SECRET_KEY = 'sk_test_example'
    try {
      expect(buyerOrderPath('order_01EXAMPLE', 'user_1')).toBe('/account/orders/order_01EXAMPLE')
      expect(buyerOrderPath('order_01EXAMPLE', null)).toBe(`/pedido/order_01EXAMPLE/${KEY}`)
    } finally {
      if (before === undefined) delete process.env.CLERK_SECRET_KEY
      else process.env.CLERK_SECRET_KEY = before
    }
  })

  test('opening the link keeps the key in a cookie and out of the address', async () => {
    const res = await open('order_01EXAMPLE', KEY)
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe('/pedido/order_01EXAMPLE')
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain(`${orderKeyCookie('order_01EXAMPLE')}=${KEY}`)
    expect(cookie).toMatch(/httponly/i)
  })

  test('a made-up link sets nothing and cannot send people elsewhere', async () => {
    for (const [id, key] of [['order_01EXAMPLE', 'short'], ['//evil.example', KEY], ['order_01/../x', KEY]]) {
      const res = await open(id, key)
      expect(res.headers.get('location'), id).toBe('/')
      expect(res.headers.get('set-cookie'), id).toBeNull()
    }
    expect(isOrderId('cart_01EXAMPLE')).toBe(false)
  })

  test('the email has to look like one', () => {
    for (const ok of ['a@b.mx', ' ana.lopez+x@correo.com.mx ']) expect(isValidEmail(ok), ok).toBe(true)
    for (const bad of ['', 'ana', 'ana@', 'ana@correo', 'a b@c.mx', 'a@b.mx,c@d.mx', null, 7]) expect(isValidEmail(bad), String(bad)).toBe(false)
  })

  test('nobody can loop orders that email a stranger', () => {
    const start = readFileSync('app/api/checkout/start/route.ts', 'utf8')
    expect(start.indexOf("checkRateLimit('checkout', `email:")).toBeGreaterThan(0)
    expect(start.indexOf("checkRateLimit('checkout', `email:")).toBeLessThan(start.indexOf('await startCheckout('))
  })

  test('an agreed price still needs the account that negotiated it', () => {
    const start = readFileSync('app/api/checkout/start/route.ts', 'utf8')
    expect(start).toMatch(/if \(!userId\) \{\s+if \(body\.offerId\) return .*status: 401/)
    expect(readFileSync('app/(shell)/checkout/page.tsx', 'utf8')).toContain('if (!user && offerId) redirect(')
    // …and every personalised buy button still carries it.
    expect(readFileSync('app/(shell)/l/[id]/ListingRenderer.tsx', 'utf8').match(/<PersonalizationBuyBox[^>]*?offerId=/g)).toHaveLength(2)
  })
})
