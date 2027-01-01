/** The agency's own details (real-estate-agency D2, D16): the one parser, so nothing unsafe reaches a page or a script tag. */
import type { Lang, Words } from './catalog'
import { parseAreas, type Area } from './areas'

export interface SiteSettings {
  name: string
  agent: string
  about: Words
  phone: string
  whatsapp: string
  email: string
  address: string
  /** State registration number (matrícula). The law wants it visible. */
  license: string
  hours: Words
  /** «Cancún y la Riviera Maya»: how the agency says where it works. */
  region: Words
  areas: Area[]
  /** A region with a drawn map; '' shows the areas as a list. */
  map: 'riviera-maya' | ''
  instagram: string
  facebook: string
  lead_emails: string[]
  /** Those whose owner said yes (`alerts.ts`). Only these are written to. */
  confirmed_emails: string[]
  ga4_id: string
  google_ads_id: string
  google_ads_label: string
  meta_pixel_id: string
  google_verification: string
  meta_verification: string
  /** Off while the name is provisional and the properties are examples: search engines are asked to wait. */
  indexable: boolean
}

export const EMPTY_SITE: SiteSettings = {
  name: '', agent: '', about: { es: '', en: '' }, phone: '', whatsapp: '', email: '', address: '', license: '', hours: { es: '', en: '' }, region: { es: '', en: '' }, areas: [], map: '', instagram: '', facebook: '',
  lead_emails: [], confirmed_emails: [], ga4_id: '', google_ads_id: '', google_ads_label: '', meta_pixel_id: '', google_verification: '', meta_verification: '', indexable: false,
}

export const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"'.]{2,}$/
/** Every one of these ends up inside a script or a tag: an exact shape or nothing. */
const IDS: Record<string, [RegExp, string]> = {
  ga4_id: [/^G-[A-Z0-9]{6,12}$/, 'El código de Google Analytics empieza con G-.'],
  google_ads_id: [/^AW-\d{8,12}$/, 'El código de Google Ads empieza con AW-.'],
  google_ads_label: [/^[\w-]{10,40}$/, 'Revisa la etiqueta de conversión de Google Ads.'],
  meta_pixel_id: [/^\d{10,20}$/, 'El pixel de Meta son solo números.'],
  google_verification: [/^[\w-]{20,80}$/, 'Pega solo el código de verificación de Google.'],
  meta_verification: [/^[a-z0-9]{20,50}$/, 'Pega solo el código de verificación de Meta.'],
}

/** Ten digits are a Mexican number; anything else must come with its country code. */
export function phoneDigits(raw: string): string | null {
  const d = raw.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '')
  const only = d.replace(/^\+/, '')
  if (only.length === 10 && !d.startsWith('+')) return `52${only}`
  if (/^521\d{10}$/.test(only)) return `52${only.slice(3)}` // the old mobile prefix, still pasted
  return only.length >= 10 && only.length <= 15 ? only : null
}

const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

export function readSite(raw: unknown): SiteSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<SiteSettings>
  return { ...EMPTY_SITE, ...r, about: { ...EMPTY_SITE.about, ...r.about }, hours: { ...EMPTY_SITE.hours, ...r.hours }, region: { ...EMPTY_SITE.region, ...r.region }, areas: Array.isArray(r.areas) ? r.areas : [], lead_emails: Array.isArray(r.lead_emails) ? r.lead_emails : [], confirmed_emails: Array.isArray(r.confirmed_emails) ? r.confirmed_emails : [] }
}

export const waitingEmails = (s: Pick<SiteSettings, 'lead_emails' | 'confirmed_emails'>) => s.lead_emails.filter((e) => !s.confirmed_emails.includes(e))
export const alertEmails = (s: Pick<SiteSettings, 'lead_emails' | 'confirmed_emails'>) => s.lead_emails.filter((e) => s.confirmed_emails.includes(e))

export function parseSite(input: Record<string, unknown>, base: SiteSettings): { ok: true; site: SiteSettings } | { ok: false; error: string } {
  const out = readSite(base)
  const given = (k: string) => input[k] !== undefined
  if (given('name')) { out.name = line(input.name, 80); if (out.name.length < 3) return { ok: false, error: 'Escribe el nombre de la inmobiliaria.' } }
  for (const [k, max] of [['agent', 80], ['address', 200], ['license', 60]] as const) if (given(k)) out[k] = line(input[k], max)
  for (const k of ['phone', 'whatsapp'] as const) if (given(k)) {
    const v = line(input[k], 30)
    if (v && !phoneDigits(v)) return { ok: false, error: `Revisa el ${k === 'phone' ? 'teléfono' : 'WhatsApp'}: 10 dígitos, o con la clave del país.` }
    out[k] = v
  }
  if (given('email')) { const v = line(input.email, 254).toLowerCase(); if (v && !EMAIL_RE.test(v)) return { ok: false, error: 'Revisa el correo.' }; out.email = v }
  for (const k of ['instagram', 'facebook'] as const) if (given(k)) {
    const v = line(input[k], 200)
    const handle = v.replace(new RegExp(`^(?:https?://)?(?:www\\.|m\\.)?${k}\\.com/`), '').replace(/^@/, '').replace(/[/?].*$/, '')
    if (v && !/^[\w.-]{2,80}$/.test(handle)) return { ok: false, error: `Revisa tu ${k === 'instagram' ? 'Instagram' : 'Facebook'}.` }
    out[k] = v ? handle : ''
  }
  for (const k of ['about', 'hours', 'region'] as const) for (const lang of ['es', 'en'] as Lang[]) if (given(`${k}_${lang}`)) {
    const v = input[`${k}_${lang}`]
    out[k] = { ...out[k], [lang]: typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, k === 'about' ? 4000 : k === 'region' ? 60 : 120) : '' }
  }
  if (given('lead_emails')) {
    const list = (Array.isArray(input.lead_emails) ? input.lead_emails : String(input.lead_emails ?? '').split(/[\s,;]+/)).map((e) => String(e).trim().toLowerCase()).filter(Boolean)
    if (list.length > 5) return { ok: false, error: 'Máximo 5 correos para los avisos.' }
    if (list.some((e) => !EMAIL_RE.test(e))) return { ok: false, error: 'Revisa los correos para los avisos.' }
    out.lead_emails = [...new Set(list)]
    out.confirmed_emails = out.confirmed_emails.filter((e) => out.lead_emails.includes(e))
  }
  for (const [k, [shape, error]] of Object.entries(IDS)) if (given(k)) {
    const v = line(input[k], 100)
    if (v && !shape.test(v)) return { ok: false, error }
    ;(out as unknown as Record<string, unknown>)[k] = v
  }
  if (given('areas')) {
    const parsed = parseAreas(input.areas)
    if (!parsed.ok) return parsed
    out.areas = parsed.areas
  }
  if (given('map')) out.map = input.map === 'riviera-maya' ? 'riviera-maya' : ''
  if (given('indexable')) out.indexable = input.indexable === true || input.indexable === 'true' || input.indexable === 'on'
  return { ok: true, site: out }
}

export function whatsappUrl(site: Pick<SiteSettings, 'whatsapp' | 'phone'>, text: string): string | null {
  const digits = phoneDigits(site.whatsapp || site.phone)
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null
}
