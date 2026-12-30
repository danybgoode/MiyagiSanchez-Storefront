import { expect, test } from '@playwright/test'
import { checkRateLimit, getClientIp, peekRateLimit } from '../lib/ratelimit'

const MINUTE = 60_000
const at = Date.UTC(2026, 11, 30)

test.describe('limits work with nothing configured', () => {
  test('the sixth claim email in an hour is refused, and says when to come back', async () => {
    for (let i = 0; i < 5; i++) expect((await checkRateLimit('claim_request', '9.9.9.1', at + i * MINUTE)).allowed).toBe(true)
    expect(await checkRateLimit('claim_request', '9.9.9.1', at + 5 * MINUTE)).toEqual({ allowed: false, retryAfter: 55 * 60, limit: 5, remaining: 0 })
    // Waiting exactly that long is enough, however often they retried meanwhile.
    for (let i = 0; i < 20; i++) await checkRateLimit('claim_request', '9.9.9.1', at + 30 * MINUTE)
    expect((await checkRateLimit('claim_request', '9.9.9.1', at + 60 * MINUTE)).allowed).toBe(true)
    expect((await checkRateLimit('claim_request', '9.9.9.1', at + 60 * MINUTE)).allowed).toBe(false)
  })

  test('one visitor never uses up another one\'s limit, nor one limit another', async () => {
    for (let i = 0; i < 6; i++) await checkRateLimit('claim_request', '9.9.9.2', at)
    expect((await checkRateLimit('claim_request', '9.9.9.3', at)).allowed).toBe(true)
    expect((await checkRateLimit('checkout', '9.9.9.2', at)).allowed).toBe(true)
  })

  test('looking does not count', async () => {
    for (let i = 0; i < 30; i++) await peekRateLimit('p2s_mail_link_device', 'd1', at)
    expect((await checkRateLimit('p2s_mail_link_device', 'd1', at)).allowed).toBe(true)
  })

  test('calls from inside the server are not one busy visitor', async () => {
    const inside = getClientIp(new Request('http://web/'))
    for (let i = 0; i < 40; i++) expect((await checkRateLimit('checkout', inside, at)).allowed).toBe(true)
    expect(getClientIp(new Request('http://web/', { headers: { 'x-real-ip': '9.9.9.4' } }))).toBe('9.9.9.4')
  })
})
