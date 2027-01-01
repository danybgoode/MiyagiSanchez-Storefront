import 'server-only'
import { OPERATIONS, workingCopy, type OperationName, type Result } from './operations'
import { ESTATE_TOOL_NAMES } from './mcp-tools'
import { STAGES, STATUSES, has, omit } from './catalog'
import { originOf, findLead, findProperty, listArticles, listLeads, listProperties, siteByShop, type EstateSite } from './store'

type Args = Record<string, unknown>
const WRITES: Record<string, OperationName> = {
  save_property: 'save_property', set_property_status: 'set_property_status', create_photo_link: 'photo_link', publish_to_mercado_libre: 'publish_mercado_libre', resolve_mercado_libre: 'resolve_mercado_libre', remove_from_mercado_libre: 'close_mercado_libre',
  get_post_kit: 'post_kit', add_lead: 'add_lead', update_lead: 'update_lead', save_article: 'save_article', save_agency: 'save_site',
}
const SITE_FIELDS = ['name', 'agent', 'phone', 'whatsapp', 'email', 'address', 'license', 'hours_es', 'hours_en', 'about_es', 'about_en', 'region_es', 'region_en', 'instagram', 'facebook']
const READS: Record<string, (site: EstateSite, args: Args) => Promise<Result>> = {
  get_agency: async (site) => {
    const [properties, leads] = await Promise.all([listProperties(site), listLeads(site, { limit: 500 })]), s = site.settings
    const by = (k: string) => properties.filter((p) => p.status === k && !p.is_example).length
    return { ok: true, message: s.name, data: {
      name: s.name, agent: s.agent, site: originOf(site), phone: s.phone, whatsapp: s.whatsapp, email: s.email, address: s.address, license: s.license, region: s.region, hours: s.hours, about: s.about, areas: s.areas.map((a) => ({ zone: a.key, name: a.name, city: a.city, state: a.state })),
      properties: Object.fromEntries(Object.keys(STATUSES).map((k) => [k, by(k)])), examples: properties.filter((p) => p.is_example).length,
      leads: Object.fromEntries(Object.keys(STAGES).map((k) => [k, leads.filter((l) => l.stage === k && !l.suspicious).length])),
    } }
  },
  list_properties: async (site, args) => {
    const rows = (await listProperties(site)).filter((r) => !has(STATUSES, args.status) || r.status === args.status).map((r) => workingCopy(site, r))
    return { ok: true, message: `${rows.length} propiedades.`, data: rows.map((r) => ({ number: r.number, title: r.title.es, kind: r.kind, zone: r.zone, price_mxn: r.price_mxn, status: r.status, is_example: r.is_example, photos: r.photos, missing_to_publish: r.status === 'draft' ? r.missing_to_publish : [], mercado_libre: r.channels.mercado_libre?.status ?? null, url: r.url })) }
  },
  get_property: async (site, args) => {
    const row = await findProperty(site, String(args.property ?? ''))
    return row ? { ok: true, message: row.data.title.es, data: workingCopy(site, row) } : { ok: false, error: 'No encontré esa propiedad.' }
  },
  list_leads: async (site, args) => {
    const rows = await listLeads(site, { suspicious: false, ...(has(STAGES, args.stage) ? { stage: args.stage } : {}), limit: Math.min(100, Math.max(1, Math.round(Number(args.limit)) || 30)) })
    return { ok: true, message: `${rows.length} contactos.`, data: rows.map((l) => omit(l, 'site_id', 'origin')) }
  },
  get_lead: async (site, args) => {
    const lead = await findLead(site, String(args.lead ?? ''))
    return lead ? { ok: true, message: lead.name, data: lead } : { ok: false, error: 'No encontré ese contacto.' }
  },
  list_articles: async (site) => ({ ok: true, message: 'Artículos.', data: await listArticles(site) }),
}

/** The agency a shop is, or null. A failed lookup throws: an agency must never be handed a shop's tools by accident. */
export const estateOfShop = (shopId: string) => siteByShop(shopId)
export const isEstateTool = (name: string) => ESTATE_TOOL_NAMES.has(name)

export async function runEstateTool(site: EstateSite, name: string, args: Args): Promise<{ isError?: true; content: Array<{ type: 'text'; text: string }> }> {
  // Measurement ids, alert addresses and areas are changed by the person in the panel, not through a sentence.
  const input = name === 'save_agency' ? Object.fromEntries(Object.entries(args).filter(([k]) => SITE_FIELDS.includes(k))) : args
  const run = READS[name] ?? OPERATIONS[WRITES[name]]
  const r = await run(site, input)
  if (!r.ok) return { isError: true, content: [{ type: 'text', text: r.error }] }
  return { content: [{ type: 'text', text: [r.message, r.warning].filter(Boolean).join('\n') }, ...(r.data === undefined ? [] : [{ type: 'text' as const, text: JSON.stringify(r.data, null, 1) }])] }
}

