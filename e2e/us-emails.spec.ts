import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { deriveEmailCopy } from '../scripts/derive-email-copy'
import { EMAIL_ENGLISH, englishBody, englishLine } from '../lib/email-english'
import { emailDate, emailLanguage, emailMoney, setEmailMarketFromCurrency, withEmailMarket } from '../lib/email-market'

// us-board S3.2 — every email about a US shop reaches its maker and buyer in English, dollars and their own clock.

const fragments = deriveEmailCopy(readFileSync(new URL('../lib/email.ts', import.meta.url), 'utf8'))

test('every Spanish fragment of an email a US maker or buyer can get has its English, and keeps its values', () => {
  const missing = fragments.filter((f) => !(f in EMAIL_ENGLISH))
  expect(missing).toEqual([])
  for (const [es, en] of Object.entries(EMAIL_ENGLISH)) {
    expect([...(en.match(/\{\d+\}/g) ?? [])].sort(), es).toEqual([...(es.match(/\{\d+\}/g) ?? [])].sort())
  }
  // Nothing in the dictionary that no email says: a stale line is a sign the source moved on without it.
  expect(Object.keys(EMAIL_ENGLISH).filter((k) => !fragments.includes(k))).toEqual([])
})

test('a whole email turns English, with tags, links and the values the sender filled in left as they were', () => {
  const body = '<h1 style="x">¡Tu pedido está en camino!</h1><p>Recibirás tu paquete pronto. Puedes rastrear el estado de tu envío en tu historial de compras.</p>'
    + '<td>Número de guía</td><td><strong>1Z999</strong></td><a href="https://miyagisanchez.com/account/orders/o1">Ver estado del pedido →</a>'
    + '<div>El vendedor tiene hasta <strong>24 horas</strong> para contactarte. Guarda este correo como comprobante de tu compra.</div>'
  expect(englishBody(body)).toBe('<h1 style="x">Your order is on its way!</h1><p>Your package is coming soon. You can follow your shipment in your order history.</p>'
    + '<td>Tracking number</td><td><strong>1Z999</strong></td><a href="https://miyagisanchez.com/account/orders/o1">View order status →</a>'
    + '<div>The seller has up to <strong>24 hours</strong> to contact you. Keep this email as your receipt.</div>')
  // A stranger's message made of `>` must not stall the send (CodeQL, PR 549): one linear pass.
  const hostile = '<p>' + '>;'.repeat(200_000) + '</p>'
  const started = Date.now()
  expect(englishBody(hostile)).toBe(hostile)
  expect(Date.now() - started).toBeLessThan(500)
  expect(englishBody('sin etiquetas')).toBe('sin etiquetas')
  expect(englishLine('🚚 Tu pedido está en camino — Taza de barro')).toBe('🚚 Your order is on its way — Taza de barro')
  expect(englishLine('Nueva oferta de $40.00 — Taza')).toBe('New offer of $40.00 — Taza')
})

test('the country comes from the money: dollars write English on New York time; anything else stays Mexico', async () => {
  const at = '2026-12-10T20:00:00Z'
  expect(emailLanguage()).toBe('es')
  await withEmailMarket('us', async () => {
    expect(emailLanguage()).toBe('en')
    expect(emailDate(at, { dateStyle: 'medium', timeStyle: 'short' })).toBe('Dec 10, 2026, 3:00 PM')
  })
  expect(emailDate(at, { dateStyle: 'medium', timeStyle: 'short' })).toMatch(/2:00/)
  expect(emailMoney(1250, 'usd')).toBe('$12.50')
  expect(emailMoney(125000, 'MXN')).toMatch(/^\$1,250\.00$/)
  // A route that learns its order half way: the rest of THAT request speaks its country, and nothing outside it.
  await withEmailMarket('mx', async () => { setEmailMarketFromCurrency('USD'); expect(emailLanguage()).toBe('en') })
  await new Promise<void>((done) => setTimeout(() => { expect(emailLanguage()).toBe('es'); done() }, 0))
})

test('every route that sends an order, offer, message or return email says which country it is about', () => {
  const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  for (const file of [
    'app/api/offers/route.ts', 'app/api/offers/[id]/buyer-respond/route.ts', 'lib/offer-respond.ts', 'app/api/cron/offer-reminders/route.ts',
    'app/api/orders/[id]/route.ts', 'app/api/orders/[id]/report-payment/route.ts', 'app/api/orders/[id]/ship-manual/route.ts', 'app/api/orders/[id]/ship/route.ts',
    'app/api/orders/[id]/return-request/route.ts', 'app/api/orders/[id]/return-request/[requestId]/route.ts', 'app/api/webhooks/stripe/route.ts',
    'lib/orders/manual-order-emails.ts', 'lib/notifications/conversation.ts', 'lib/shop-chat/handoff-server.ts',
  ]) expect(src(file), file).toMatch(/setEmailMarketFromCurrency\(|withEmailMarket\(/)
  // The transport is where it turns English, so no sender can forget it.
  expect(src('lib/email.ts')).toContain("const english = language === 'en' || emailLanguage() === 'en'")
  expect(src('lib/email.ts')).not.toMatch(/toLocaleString\('es-MX', \{ timeZone: 'America\/Mexico_City', dateStyle: 'medium', timeStyle: 'short' \}\)/)
})
