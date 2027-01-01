import 'server-only'
/**
 * Every database read and write of a real estate agency (real-estate-agency D1, D6, D7).
 *
 * 🚨 Every function takes the SITE the caller already resolved (from a session, a shop credential or a public slug) and
 * scopes its query by it. No function accepts an id from a request without also matching `site_id`.
 */
import { createHash, randomBytes } from 'node:crypto'
import { revalidateTag, unstable_cache } from 'next/cache'
import { db } from '@/lib/supabase'
import { readShopFresh } from '@/lib/listings'
import { connectedDomain, estateOrigin, type EstateHost } from './hosts'
import { inLanguage, parseArticle, articleSlug, type ArticleData, type ArticleRow } from './article'
import { MAX_PHOTOS, missingToPublish, parseProperty, propertySlug, publicProperty, visibleProperties, type ChannelState, type Photo, type PropertyRow, type PublicProperty } from './property'
import { parseSite, readSite, type SiteSettings } from './site'
import { STAGES, STATUSES, has, omit, type Lang, type Stage, type Status } from './catalog'
import type { NewLead } from './lead'

const TAG = 'estate'
export const refreshSite = () => revalidateTag(TAG, { expire: 0 })

export interface EstateSite { id: string; shop_id: string; slug: string; domain: string | null; owner: string | null; settings: SiteSettings; feed_token: string; ml_leads_at: string | null; paused: boolean }
type SiteRow = { id: string; shop_id: string; settings: unknown; feed_token: string; ml_leads_at: string | null; paused: boolean; marketplace_shops: unknown }
const SITE_COLS = 'id, shop_id, settings, feed_token, ml_leads_at, paused, marketplace_shops!inner(slug, custom_domain, custom_domain_verified, clerk_user_id)'

function toSite(row: SiteRow): EstateSite {
  const shop = (Array.isArray(row.marketplace_shops) ? row.marketplace_shops[0] : row.marketplace_shops) as { slug: string; custom_domain: string | null; custom_domain_verified: boolean | null; clerk_user_id: string | null }
  return { id: row.id, shop_id: row.shop_id, slug: shop.slug, domain: connectedDomain(shop), owner: shop.clerk_user_id, settings: readSite(row.settings), feed_token: row.feed_token, ml_leads_at: row.ml_leads_at, paused: row.paused }
}
export const originOf = (s: Pick<EstateSite, 'slug' | 'domain'>): string => estateOrigin({ slug: s.slug, domain: s.domain } satisfies EstateHost)

/** Throws when the database cannot answer: «no agency» and «could not check» are different facts. */
async function siteBy(column: string, value: string): Promise<EstateSite | null> {
  const { data, error } = await db.from('estate_sites').select(SITE_COLS).eq(column, value).maybeSingle()
  if (error) throw new Error(`estate site: ${error.message}`)
  return data ? toSite(data as unknown as SiteRow) : null
}
export const siteByShop = (shopId: string) => siteBy('shop_id', shopId)
export const siteBySlug = (slug: string) => siteBy('marketplace_shops.slug', slug)
export const siteByFeedToken = (token: string) => (/^[\w-]{32,80}$/.test(token) ? siteBy('feed_token', token) : Promise.resolve(null))
export async function allSites(): Promise<EstateSite[]> {
  const { data, error } = await db.from('estate_sites').select(SITE_COLS)
  if (error) throw new Error(`estate sites: ${error.message}`)
  return (data as unknown as SiteRow[]).map(toSite)
}

export async function saveSite(site: EstateSite, input: Record<string, unknown>): Promise<{ ok: true; settings: SiteSettings } | { ok: false; error: string }> {
  const parsed = parseSite(input, site.settings)
  if (!parsed.ok) return parsed
  const { error } = await db.from('estate_sites').update({ settings: parsed.site, updated_at: new Date().toISOString() }).eq('id', site.id)
  if (error) return { ok: false, error: 'No se pudo guardar. Intenta de nuevo.' }
  refreshSite()
  return { ok: true, settings: parsed.site }
}
/** The owner of an address said yes to the alerts. «gone»: the agency no longer lists it. */
export async function confirmAlertEmail(siteId: string, email: string): Promise<'done' | 'gone' | 'failed'> {
  try {
    const site = await siteBy('id', siteId)
    if (!site?.settings.lead_emails.includes(email)) return 'gone'
    const settings = { ...site.settings, confirmed_emails: [...new Set([...site.settings.confirmed_emails, email])] }
    const { error } = await db.from('estate_sites').update({ settings }).eq('id', siteId)
    return error ? 'failed' : 'done'
  } catch { return 'failed' }
}
export const newFeedToken = () => randomBytes(30).toString('base64url')
export async function replaceFeedToken(site: EstateSite): Promise<string | null> {
  const feed_token = newFeedToken()
  const { error } = await db.from('estate_sites').update({ feed_token }).eq('id', site.id)
  return error ? null : feed_token
}

// ── What the public site shows ────────────────────────────────────────────────

export interface PublicArticle { slug: string; title: string; summary: string; body: string; published_at: string | null }
export interface PublicEstate {
  site_id: string; slug: string; origin: string
  settings: Omit<SiteSettings, 'lead_emails' | 'confirmed_emails'>
  properties: Record<Lang, PublicProperty[]>
  articles: Record<Lang, PublicArticle[]>
  /** The shop behind it is paused: no plan, or stopped by us. The same rule that hides a shop (Medusa's seller status). */
  paused: boolean
  /** Only examples so far. */
  only_examples: boolean
}

/** True when the shop may not be seen. Throws when that cannot be known: «could not check» is not «open». */
export async function isPaused(slug: string): Promise<boolean> {
  const shop = await readShopFresh(slug)
  if (shop.state === 'unavailable') throw new Error(`estate shop status: ${shop.reason}`)
  return shop.state === 'absent'
}

/** While the commerce engine cannot be asked, its last answer stands: a restart changes nothing on anybody's site. */
async function pausedOrLast(site: EstateSite): Promise<boolean> {
  let now: boolean
  try { now = await isPaused(site.slug) } catch (e) { console.error('[estate] paused?', e); return site.paused }
  if (now !== site.paused) {
    const { error } = await db.from('estate_sites').update({ paused: now }).eq('id', site.id)
    if (error) console.error('[estate] paused not remembered:', error.message)
  }
  return now
}

async function readPublicEstate(slug: string): Promise<PublicEstate | null> {
  const site = await siteBySlug(slug)
  if (!site) return null
  const [props, arts, paused] = await Promise.all([listProperties(site), listArticles(site), pausedOrLast(site)])
  const visible = visibleProperties(props)
  const settings = omit(site.settings, 'lead_emails', 'confirmed_emails')
  const inLang = (lang: Lang) => visible.map((r) => publicProperty(r, lang, site.settings.areas)).filter((p): p is PublicProperty => !!p)
  const articlesIn = (lang: Lang): PublicArticle[] => arts.filter((a) => a.published).flatMap((a) => {
    const t = inLanguage(a.data, lang)
    return t ? [{ slug: a.slug, ...t, published_at: a.published_at }] : []
  })
  return {
    site_id: site.id, slug: site.slug, origin: originOf(site), settings,
    properties: { es: inLang('es'), en: inLang('en') }, articles: { es: articlesIn('es'), en: articlesIn('en') },
    paused,
    only_examples: visible.length > 0 && visible.every((r) => r.is_example),
  }
}
/** Saved until something changes. A failed read throws, so a bad minute is never saved as an empty site. */
export const getPublicEstate = (slug: string) => unstable_cache(() => readPublicEstate(slug), ['estate-public-v1', slug], { tags: [TAG], revalidate: 3600 })()

// ── Properties ────────────────────────────────────────────────────────────────

export async function listProperties(site: Pick<EstateSite, 'id'>): Promise<PropertyRow[]> {
  const { data, error } = await db.from('estate_properties').select('*').eq('site_id', site.id).order('ref', { ascending: false })
  if (error) throw new Error(`estate properties: ${error.message}`)
  return data as PropertyRow[]
}

/** By id or by the number she says out loud. */
export async function findProperty(site: Pick<EstateSite, 'id'>, key: string | number): Promise<PropertyRow | null> {
  const k = String(key).trim().replace(/^#/, '')
  const byRef = /^\d{1,6}$/.test(k)
  if (!byRef && !/^[0-9a-f-]{36}$/i.test(k)) return null
  const { data, error } = await db.from('estate_properties').select('*').eq('site_id', site.id).eq(byRef ? 'ref' : 'id', byRef ? Number(k) : k).maybeSingle()
  if (error) throw new Error(`estate property: ${error.message}`)
  return (data as PropertyRow | null) ?? null
}

export type Saved<T> = { ok: true; row: T } | { ok: false; error: string }

export async function createProperty(site: EstateSite, input: Record<string, unknown>, extra: { is_example?: boolean; photos?: Photo[]; status?: Status; featured?: boolean } = {}): Promise<Saved<PropertyRow>> {
  const parsed = parseProperty(input, site.settings.areas)
  if (!parsed.ok) return parsed
  // Two saves at once may pick the same number; the table refuses the second, which simply takes the next one.
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: last, error: readError } = await db.from('estate_properties').select('ref').eq('site_id', site.id).order('ref', { ascending: false }).limit(1).maybeSingle()
    if (readError) break
    const ref = ((last as { ref: number } | null)?.ref ?? 100) + 1
    const { data, error } = await db.from('estate_properties').insert({
      site_id: site.id, ref, slug: propertySlug(parsed.data, ref), data: parsed.data, photos: extra.photos ?? [], is_example: extra.is_example ?? false,
      featured: extra.featured ?? false, status: extra.status ?? 'draft', published_at: extra.status === 'published' ? new Date().toISOString() : null,
    }).select('*').single()
    if (data) { refreshSite(); return { ok: true, row: data as PropertyRow } }
    if (error?.code !== '23505') break
  }
  return { ok: false, error: 'No se pudo guardar la propiedad. Intenta de nuevo.' }
}

export async function updateProperty(site: EstateSite, row: PropertyRow, input: Record<string, unknown>): Promise<Saved<PropertyRow>> {
  const parsed = parseProperty(input, site.settings.areas, row.data)
  if (!parsed.ok) return parsed
  if (row.status === 'published' || row.status === 'reserved') {
    const missing = row.is_example ? [] : missingToPublish(parsed.data, row.photos)
    if (missing.length) return { ok: false, error: `Esta propiedad ya es pública y no puede quedarse sin: ${missing.join(', ')}.` }
  }
  // The address of a public property never moves: it is printed, shared and indexed.
  const slug = row.published_at ? row.slug : propertySlug(parsed.data, row.ref)
  return write(site, row, { data: parsed.data, slug, ...(typeof input.featured === 'boolean' ? { featured: input.featured } : {}) })
}

/** `onlyIfUnchanged`: refuses when somebody wrote since `row` was read, for the changes that would undo theirs. */
async function write(site: Pick<EstateSite, 'id'>, row: PropertyRow, patch: Partial<PropertyRow>, onlyIfUnchanged = false, whileAd?: string): Promise<Saved<PropertyRow>> {
  let q = db.from('estate_properties').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', row.id).eq('site_id', site.id)
  if (onlyIfUnchanged) q = q.eq('updated_at', row.updated_at)
  if (whileAd) q = q.eq('channels->mercado_libre->>id', whileAd)
  const { data, error } = await q.select('*').maybeSingle()
  if (!error && !data && onlyIfUnchanged) return { ok: false, error: 'Alguien más cambió esta propiedad hace un momento. Intenta de nuevo.' }
  if (error || !data) return { ok: false, error: 'No se pudo guardar. Intenta de nuevo.' }
  refreshSite()
  return { ok: true, row: data as PropertyRow }
}

export async function setPropertyStatus(site: EstateSite, row: PropertyRow, status: unknown): Promise<Saved<PropertyRow>> {
  if (!has(STATUSES, status)) return { ok: false, error: `Estados posibles: ${Object.keys(STATUSES).join(', ')}.` }
  if (status === 'published' || status === 'reserved') {
    const missing = row.is_example ? [] : missingToPublish(row.data, row.photos)
    if (missing.length) return { ok: false, error: `Para publicarla falta: ${missing.join(', ')}.` }
  }
  return write(site, row, { status, ...(status === 'published' && !row.published_at ? { published_at: new Date().toISOString() } : {}) })
}

export async function addPhoto(site: Pick<EstateSite, 'id'>, row: Pick<PropertyRow, 'id'>, photo: Photo): Promise<number | null> {
  const { data: mine } = await db.from('estate_properties').select('id').eq('id', row.id).eq('site_id', site.id).maybeSingle()
  if (!mine) return null
  const { data, error } = await db.rpc('estate_add_photo', { p_property: row.id, p_photo: photo })
  if (error || typeof data !== 'number') return null
  refreshSite()
  return data
}

/**
 * Reorder, retitle or remove. Only photos already on the property are accepted, so no address can be planted. What is
 * removed is named: a photo that arrived from the phone while this page was open is kept, at the end.
 */
export async function setPhotos(site: EstateSite, row: PropertyRow, next: unknown, removed: unknown): Promise<Saved<PropertyRow>> {
  if (!Array.isArray(next) || next.length > MAX_PHOTOS) return { ok: false, error: 'No se pudo leer el orden de las fotos.' }
  const have = new Map(row.photos.map((p) => [p.url, p]))
  const photos: Photo[] = []
  for (const item of next as Array<{ url?: unknown; kind?: unknown; alt?: unknown }>) {
    const old = typeof item?.url === 'string' ? have.get(item.url) : undefined
    if (!old) return { ok: false, error: 'Una de las fotos ya no está. Recarga la página.' }
    have.delete(old.url)
    photos.push({ url: old.url, kind: item.kind === 'plan' ? 'plan' : 'photo', ...(typeof item.alt === 'string' && item.alt.trim() ? { alt: item.alt.trim().slice(0, 140) } : {}) })
  }
  const gone = new Set(Array.isArray(removed) ? removed : [])
  photos.push(...[...have.values()].filter((p) => !gone.has(p.url)))
  if (row.status !== 'draft' && row.status !== 'archived' && !photos.some((p) => p.kind === 'photo')) return { ok: false, error: 'Una propiedad pública necesita al menos una foto.' }
  return write(site, row, { photos }, true)
}

export async function setChannel(site: Pick<EstateSite, 'id'>, row: PropertyRow, name: string, state: ChannelState, onlyIfUnchanged = false): Promise<Saved<PropertyRow>> {
  return write(site, row, { channels: { ...row.channels, [name]: { ...row.channels[name], ...state, at: new Date().toISOString() } } }, onlyIfUnchanged)
}

/** What an answer about ONE ad says, kept only while the property still has that ad: the answer may come late. */
export async function setAd(site: Pick<EstateSite, 'id'>, row: PropertyRow, id: string, state: ChannelState): Promise<Saved<PropertyRow>> {
  return write(site, row, { channels: { ...row.channels, mercado_libre: { ...row.channels.mercado_libre, ...state, at: new Date().toISOString() } } }, false, id)
}

// ── One-time photo links (D15) ────────────────────────────────────────────────

const hash = (token: string) => createHash('sha256').update(token).digest('hex')
export async function createPhotoLink(row: Pick<PropertyRow, 'id'>): Promise<string | null> {
  const token = randomBytes(24).toString('base64url')
  const { error } = await db.from('estate_photo_links').insert({ token_hash: hash(token), property_id: row.id, expires_at: new Date(Date.now() + 24 * 3_600_000).toISOString() })
  return error ? null : token
}
export async function propertyByPhotoLink(token: string): Promise<PropertyRow | null> {
  if (!/^[\w-]{20,60}$/.test(token)) return null
  const { data, error } = await db.from('estate_photo_links').select('expires_at, estate_properties!inner(*)').eq('token_hash', hash(token)).gt('expires_at', new Date().toISOString()).maybeSingle()
  if (error || !data) return null
  const p = (data as unknown as { estate_properties: PropertyRow | PropertyRow[] }).estate_properties
  return Array.isArray(p) ? p[0] ?? null : p
}

// ── Enquiries ─────────────────────────────────────────────────────────────────

export interface LeadRow {
  id: string; site_id: string; property_id: string | null; source: keyof typeof import('./catalog').SOURCES; name: string; phone: string | null; email: string | null
  message: string | null; language: Lang; stage: Stage; suspicious: boolean; follow_up_on: string | null; origin: Record<string, string>; created_at: string; updated_at: string
  property: { ref: number; title: string; slug: string } | null
}
export interface LeadEvent { id: string; kind: 'note' | 'stage' | 'follow_up' | 'message'; body: string; created_at: string }
const LEAD_COLS = '*, estate_properties(ref, slug, data)'
function toLead(raw: Record<string, unknown>): LeadRow {
  const p = raw.estate_properties as { ref: number; slug: string; data: PropertyRow['data'] } | null | undefined
  return { ...(omit(raw, 'estate_properties', 'external_id') as unknown as LeadRow), property: p ? { ref: p.ref, slug: p.slug, title: p.data.title.es } : null }
}

export async function listLeads(site: Pick<EstateSite, 'id'>, opts: { stage?: Stage; property_id?: string; suspicious?: boolean; limit?: number } = {}): Promise<LeadRow[]> {
  let q = db.from('estate_leads').select(LEAD_COLS).eq('site_id', site.id)
  if (opts.stage) q = q.eq('stage', opts.stage)
  if (opts.suspicious !== undefined) q = q.eq('suspicious', opts.suspicious)
  if (opts.property_id) q = q.eq('property_id', opts.property_id)
  const { data, error } = await q.order('created_at', { ascending: false }).limit(opts.limit ?? 200)
  if (error) throw new Error(`estate leads: ${error.message}`)
  return (data as Array<Record<string, unknown>>).map(toLead)
}

export async function findLead(site: Pick<EstateSite, 'id'>, id: string): Promise<(LeadRow & { events: LeadEvent[] }) | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const [lead, events] = await Promise.all([
    db.from('estate_leads').select(LEAD_COLS).eq('site_id', site.id).eq('id', id).maybeSingle(),
    db.from('estate_lead_events').select('id, kind, body, created_at, estate_leads!inner(site_id)').eq('lead_id', id).eq('estate_leads.site_id', site.id).order('created_at', { ascending: true }),
  ])
  if (lead.error || events.error) throw new Error(`estate lead: ${(lead.error ?? events.error)?.message}`)
  return lead.data ? { ...toLead(lead.data as Record<string, unknown>), events: (events.data as unknown as LeadEvent[]).map(({ id: i, kind, body, created_at }) => ({ id: i, kind, body, created_at })) } : null
}

/** The new enquiry's id; «known» when a portal sent the same one again, or one she erased; null when it could not be stored. */
export async function storeLead(lead: NewLead): Promise<string | 'known' | null> {
  if (lead.external_id) {
    const { data: erased, error } = await db.from('estate_forgotten_leads').select('site_id').eq('site_id', lead.site_id).eq('source', lead.source).eq('external_id', lead.external_id).maybeSingle()
    if (error) { console.error('[estate] erased contacts:', error.message); return null }
    if (erased) return 'known'
  }
  const { data, error } = await db.from('estate_leads').insert(lead).select('id').single()
  if (error) {
    if (error.code === '23505') return 'known'
    console.error('[estate] enquiry not stored:', error.message)
    return null
  }
  return (data as { id: string }).id
}

export async function publicPropertyId(siteId: string, id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const { data } = await db.from('estate_properties').select('id').eq('site_id', siteId).eq('id', id).in('status', ['published', 'reserved', 'sold']).maybeSingle()
  return (data as { id: string } | null)?.id ?? null
}

export async function updateLead(site: Pick<EstateSite, 'id'>, id: string, input: { stage?: unknown; follow_up_on?: unknown; note?: unknown; suspicious?: unknown }): Promise<Saved<LeadRow>> {
  const lead = await findLead(site, id)
  if (!lead) return { ok: false, error: 'No encontré ese contacto.' }
  const patch: Record<string, unknown> = {}, events: Array<{ lead_id: string; kind: LeadEvent['kind']; body: string }> = []
  if (input.stage !== undefined && input.stage !== lead.stage) {
    if (!has(STAGES, input.stage)) return { ok: false, error: `Etapas posibles: ${Object.keys(STAGES).join(', ')}.` }
    patch.stage = input.stage
    events.push({ lead_id: id, kind: 'stage', body: `${STAGES[lead.stage].es} → ${STAGES[input.stage].es}` })
  }
  if (input.follow_up_on !== undefined) {
    const d = input.follow_up_on || null
    if (d !== null && (typeof d !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d)))) return { ok: false, error: 'La fecha va como 2027-01-31.' }
    if (d !== lead.follow_up_on) { patch.follow_up_on = d; events.push({ lead_id: id, kind: 'follow_up', body: d ? `Recordatorio: ${d}` : 'Recordatorio quitado' }) }
  }
  if (typeof input.suspicious === 'boolean') patch.suspicious = input.suspicious
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 4000) : ''
  if (note) events.push({ lead_id: id, kind: 'note', body: note })
  if (Object.keys(patch).length || events.length) {
    const { error } = await db.from('estate_leads').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).eq('site_id', site.id)
    if (error) return { ok: false, error: 'No se pudo guardar. Intenta de nuevo.' }
  }
  if (events.length) {
    const { error } = await db.from('estate_lead_events').insert(events)
    if (error) return { ok: false, error: note ? 'La nota no se guardó. Intenta de nuevo.' : 'Se guardó el cambio, pero no quedó en el historial.' }
  }
  return { ok: true, row: { ...lead, ...patch } as LeadRow }
}

/** For good: a buyer may ask for their details to be erased. */
export async function deleteLead(site: Pick<EstateSite, 'id'>, id: string): Promise<boolean> {
  // Remembered first: erased and back the next morning would be worse than asking her to press again.
  const { data: lead, error: readError } = await db.from('estate_leads').select('source, external_id').eq('id', id).eq('site_id', site.id).maybeSingle()
  if (readError || !lead) return false
  if (lead.external_id) {
    const { error: markError } = await db.from('estate_forgotten_leads').upsert({ site_id: site.id, source: lead.source, external_id: lead.external_id })
    if (markError) return false
  }
  const { data, error } = await db.from('estate_leads').delete().eq('id', id).eq('site_id', site.id).select('id')
  return !error && (data?.length ?? 0) === 1
}

export async function dueLeads(site: Pick<EstateSite, 'id'>, today: string): Promise<LeadRow[]> {
  const { data, error } = await db.from('estate_leads').select(LEAD_COLS).eq('site_id', site.id).lte('follow_up_on', today).not('stage', 'in', '(won,lost)').order('follow_up_on', { ascending: true })
  if (error) throw new Error(`estate due: ${error.message}`)
  return (data as Array<Record<string, unknown>>).map(toLead)
}
export async function setMlLeadsAt(site: Pick<EstateSite, 'id'>, at: string): Promise<void> {
  await db.from('estate_sites').update({ ml_leads_at: at }).eq('id', site.id)
}

// ── Articles ──────────────────────────────────────────────────────────────────

export async function listArticles(site: Pick<EstateSite, 'id'>): Promise<ArticleRow[]> {
  const { data, error } = await db.from('estate_articles').select('id, slug, published, data, published_at, updated_at').eq('site_id', site.id).order('created_at', { ascending: false })
  if (error) throw new Error(`estate articles: ${error.message}`)
  return data as ArticleRow[]
}
export async function saveArticle(site: EstateSite, input: Record<string, unknown>): Promise<Saved<ArticleRow>> {
  const rows = await listArticles(site)
  const key = typeof input.id === 'string' && input.id ? input.id : null
  const old = key ? rows.find((r) => r.id === key || r.slug === key) : undefined
  if (key && !old) return { ok: false, error: 'No encontré ese artículo.' }
  const parsed = parseArticle(input, old?.data)
  if (!parsed.ok) return parsed
  const data: ArticleData = parsed.data
  const published = typeof input.published === 'boolean' ? input.published : old?.published ?? false
  const fields = { data, published, published_at: old?.published_at ?? (published ? new Date().toISOString() : null), updated_at: new Date().toISOString() }
  let slug = old?.slug ?? articleSlug(data)
  if (!old) for (let n = 2; rows.some((r) => r.slug === slug); n++) slug = `${articleSlug(data)}-${n}`
  const q = old ? db.from('estate_articles').update(fields).eq('id', old.id).eq('site_id', site.id) : db.from('estate_articles').insert({ ...fields, slug, site_id: site.id })
  const { data: row, error } = await q.select('id, slug, published, data, published_at, updated_at').single()
  if (error || !row) return { ok: false, error: 'No se pudo guardar el artículo. Intenta de nuevo.' }
  refreshSite()
  return { ok: true, row: row as ArticleRow }
}
