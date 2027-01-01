/**
 * An enquiry, from any door, pure (real-estate-agency D5, D6). Order: parse → limit → site → property → store → tell her.
 * Stored before anybody is told, and a failed email never turns a saved enquiry into an error the buyer sees.
 */
import type { Lang, Source } from './catalog'
import { EMAIL_RE } from './site'

export interface LeadInput {
  name: string; phone: string | null; email: string | null; message: string | null; language: Lang
  property: string | null; suspicious: boolean; origin: Record<string, string>
}
export interface NewLead extends Omit<LeadInput, 'property'> { site_id: string; property_id: string | null; source: Source; external_id: string | null; created_at?: string }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const TAGS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'] as const

/** A person types for a few seconds and does not fill a field they cannot see. Either sign only marks (D5). */
export const MIN_TYPING_MS = 2500

export function parseLead(body: Record<string, unknown>, now: number): { ok: true; lead: LeadInput } | { ok: false; field: 'name' | 'contact' | 'email' } {
  const name = str(body.name, 120), phone = str(body.phone, 40), email = str(body.email, 254).toLowerCase(), message = str(body.message, 4000)
  if (!name) return { ok: false, field: 'name' }
  const digits = phone.replace(/\D/g, '')
  if (email && !EMAIL_RE.test(email)) return { ok: false, field: 'email' }
  if (!email && digits.length < 8) return { ok: false, field: 'contact' }
  const started = Number(body.started)
  const origin: Record<string, string> = {}
  const page = str(body.page, 300)
  if (page.startsWith('/')) origin.page = page
  for (const t of TAGS) { const v = str(body[t], 200); if (v) origin[t] = v }
  return {
    ok: true,
    lead: {
      name, phone: digits.length >= 8 ? phone : null, email: email || null, message: message || null, language: body.language === 'en' ? 'en' : 'es',
      property: str(body.property, 64) || null, origin,
      suspicious: str(body.website, 200) !== '' || (started > 0 && now - started < MIN_TYPING_MS) || (message.match(/https?:\/\//g)?.length ?? 0) > 1,
    },
  }
}

export interface LeadSite { id: string; slug: string; name: string }
export interface LeadDeps {
  allowed: () => Promise<boolean>
  readSite: (slug: string) => Promise<LeadSite | null | 'unavailable'>
  /** The id when that property is on THIS site and public; null otherwise. */
  propertyOf: (siteId: string, id: string) => Promise<string | null>
  store: (lead: NewLead) => Promise<string | null>
  notify: (site: LeadSite, leadId: string, lead: NewLead) => Promise<void>
  now: () => number
}
export type LeadOutcome = { status: 200 | 400 | 404 | 429 | 503; field?: string }

export async function receiveLead(slug: string, body: Record<string, unknown>, deps: LeadDeps): Promise<LeadOutcome> {
  const parsed = parseLead(body, deps.now())
  if (!parsed.ok) return { status: 400, field: parsed.field }
  if (!(await deps.allowed())) return { status: 429 }
  const site = await deps.readSite(slug)
  if (site === 'unavailable') return { status: 503 }
  if (!site) return { status: 404 }
  const { property, ...rest } = parsed.lead
  const lead: NewLead = { ...rest, site_id: site.id, property_id: property ? await deps.propertyOf(site.id, property) : null, source: 'site', external_id: null }
  const id = await deps.store(lead)
  if (!id) return { status: 503 }
  // A robot's message waits in the inbox, marked, without ringing her phone.
  if (!lead.suspicious) await deps.notify(site, id, lead).catch((error) => console.error('[estate] enquiry saved, alert failed:', id, error))
  return { status: 200 }
}

export interface DueLead { id: string; name: string; phone: string | null; follow_up_on: string; property: string | null }
/** «Hoy» in Mexico's main time zone, which has no summer time; the morning run falls on the same date in all of them. */
export const mexicoToday = (now: number): string => new Date(now - 6 * 3_600_000).toISOString().slice(0, 10)
