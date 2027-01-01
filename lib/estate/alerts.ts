import 'server-only'
/**
 * Who may receive an agency's alerts. An address typed in the panel gets nothing but one question until its owner presses
 * «Sí, quiero recibirlos»: otherwise anybody could point a stranger's inbox at a public form.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { sendEstateAlertInvite } from '@/lib/email'
import { checkRateLimit } from '@/lib/ratelimit'
import type { EstateSite } from './store'

export function alertKey(siteId: string, email: string, secret: string | undefined = process.env.CLERK_SECRET_KEY): string | null {
  if (!secret) return null
  const key = createHmac('sha256', secret).update('estate-alerts:v1').digest()
  return createHmac('sha256', key).update(`${siteId}\n${email.toLowerCase()}`).digest('base64url')
}
export function alertKeyMatches(siteId: string, email: string, got: string): boolean {
  const want = Buffer.from(alertKey(siteId, email) ?? ''), given = Buffer.from(got)
  return want.length > 0 && want.length === given.length && timingSafeEqual(want, given)
}

/** Asks each address that has not said yes. Returns the ones the question could not be sent to. */
export async function inviteAlerts(site: Pick<EstateSite, 'id'>, name: string, emails: readonly string[]): Promise<string[]> {
  const failed: string[] = []
  for (const to of emails) {
    const key = alertKey(site.id, to)
    const url = `https://miyagisanchez.com/api/estate/alerts?${new URLSearchParams({ s: site.id, e: to, k: key ?? '' })}`
    const sent = key && (await checkRateLimit('estate_invite', site.id)).allowed && (await sendEstateAlertInvite(to, { site: site.id, name, url })).ok
    if (!sent) failed.push(to)
  }
  return failed
}
