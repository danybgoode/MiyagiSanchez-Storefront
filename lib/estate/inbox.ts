import 'server-only'
/** Where enquiries meet: telling her at once, fetching those of Mercado Libre, and the morning list (D5, D6). */
import { sendEstateFollowUps, sendEstateLead } from '@/lib/email'
import { dispatchToSeller } from '@/lib/notifications/dispatch'
import { checkRateLimit } from '@/lib/ratelimit'
import { mexicoToday, type LeadDeps, type NewLead } from './lead'
import { classifiedCall, type MlLead } from './ml'
import * as store from './store'
import type { EstateSite } from './store'
import { alertEmails } from './site'

const PANEL = 'https://miyagisanchez.com/shop/manage/inmobiliaria'

async function tell(site: EstateSite, id: string, lead: NewLead): Promise<void> {
  const property = lead.property_id ? await store.findProperty(site, lead.property_id) : null
  const ctx = { name: lead.name, phone: lead.phone, email: lead.email, message: lead.message, english: lead.language === 'en', property: property ? `${property.data.title.es} (${property.ref})` : null, source: lead.source === 'mercado_libre' ? 'Mercado Libre' : 'tu sitio', url: `${PANEL}/contactos/${id}` }
  const chosen = alertEmails(site.settings)
  const results = await Promise.allSettled([
    ...chosen.map((to) => sendEstateLead(to, ctx)),
    site.owner ? dispatchToSeller(site.owner, {
      group: 'mensajes',
      ...(chosen.length ? {} : { email: async (to: string) => { await sendEstateLead(to, ctx) } }),
      push: { kind: 'new_message', title: `Nuevo contacto: ${lead.name}`, body: property?.data.title.es ?? lead.message?.slice(0, 120) ?? 'Te escribió desde tu sitio.', url: `/shop/manage/inmobiliaria/contactos/${id}` },
    }) : Promise.resolve(),
  ])
  for (const r of results) if (r.status === 'rejected' || (r.value && typeof r.value === 'object' && 'ok' in r.value && !r.value.ok)) console.error('[estate] alert not sent for enquiry', id)
}

export function leadDeps(ip: string, slug: string): LeadDeps {
  let found: EstateSite | null = null
  return {
    now: Date.now,
    allowed: async () => (await checkRateLimit('estate_lead', ip)).allowed && (await checkRateLimit('estate_lead_site', slug)).allowed,
    readSite: async (s) => { try { found = await store.siteBySlug(s); return found && { id: found.id, slug: found.slug, name: found.settings.name } } catch { return 'unavailable' } },
    propertyOf: store.publicPropertyId,
    store: async (lead) => { const id = await store.storeLead(lead); return id === 'known' ? null : id },
    notify: async (_site, id, lead) => { if (found) await tell(found, id, lead) },
  }
}

/** The people who asked on Mercado Libre, into the same inbox. The same contact twice is one enquiry (the table says so). */
export async function fetchMercadoLibreLeads(site: EstateSite, now = Date.now()): Promise<{ added: number } | { error: string }> {
  const since = site.ml_leads_at ? Date.parse(site.ml_leads_at) : now - 30 * 86_400_000
  const day = (t: number) => new Date(t).toISOString().slice(0, 10)
  // Too many for one answer: take the older half of the days, and the next run goes on from there.
  const from = since - 2 * 86_400_000
  let until = now, reply: Awaited<ReturnType<typeof classifiedCall<{ leads: MlLead[]; truncated: boolean }>>>
  for (;;) {
    reply = await classifiedCall(site.slug, { action: 'leads', from: day(from), to: day(until + 86_400_000) })
    if (!reply.ok || !reply.data.truncated || until - from < 2 * 86_400_000) break
    until = from + (until - from) / 2
  }
  if (reply.ok && reply.data.truncated) console.error('[estate] ml-leads-over-limit', site.slug)
  if (!reply.ok) return reply.code === 'ML_NOT_CONNECTED' ? { added: 0 } : { error: reply.code }
  const rows = await store.listProperties(site)
  let added = 0
  for (const l of reply.data.leads) {
    if (!l.phone && !l.email) continue
    const lead: NewLead = {
      site_id: site.id, property_id: rows.find((r) => r.channels.mercado_libre?.id === l.item_id)?.id ?? null, source: 'mercado_libre', external_id: l.id, name: (l.name || 'Sin nombre').slice(0, 120), phone: l.phone?.slice(0, 40) ?? null, email: l.email?.slice(0, 254) ?? null,
      message: l.text?.slice(0, 4000) ?? (l.unread ? 'Te hizo una pregunta, pero no pudimos leerla. Está en Mercado Libre.' : null) ?? (l.type === 'whatsapp' ? 'Te buscó por WhatsApp.' : l.type === 'call' ? 'Pidió tu teléfono.' : l.type === 'schedule' ? 'Quiere agendar una visita.' : null), language: 'es', suspicious: false, origin: { item: l.item_id, type: l.type },
      ...(l.created_at && !Number.isNaN(Date.parse(l.created_at)) ? { created_at: new Date(l.created_at).toISOString() } : {}),
    }
    const id = await store.storeLead(lead)
    if (id === null) return { error: 'STORE' } // the marker stays where it was, so the next run picks these up again
    // The first reading brings a month of people: they go to the list, and only the recent ones ring her phone.
    const recent = !lead.created_at || now - Date.parse(lead.created_at) < 3 * 86_400_000
    if (id !== 'known') { added++; if (recent) await tell(site, id, lead).catch((e) => console.error('[estate] alert', id, e)) }
  }
  await store.setMlLeadsAt(site, new Date(until).toISOString())
  return { added }
}

/** Every morning: what Mercado Libre brought, and who she said she would call today. One agency failing never stops the next. */
export async function estateDaily(now = Date.now()): Promise<Array<Record<string, unknown>>> {
  const today = mexicoToday(now), out: Array<Record<string, unknown>> = []
  for (const site of await store.allSites()) {
    const line: Record<string, unknown> = { slug: site.slug }
    try {
      line.ml = await fetchMercadoLibreLeads(site, now)
      const due = await store.dueLeads(site, today)
      line.due = due.length
      if (due.length) {
        const ctx = { site: site.id, day: today, url: PANEL, leads: due.map((l) => ({ name: l.name, phone: l.phone, email: l.email, property: l.property?.title ?? null, late: l.follow_up_on! < today, url: `${PANEL}/contactos/${l.id}` })) }
        const chosen = alertEmails(site.settings)
        if (chosen.length) line.reminders = (await Promise.all(chosen.map((to) => sendEstateFollowUps(to, ctx)))).map((r) => r.ok)
        else if (site.owner) await dispatchToSeller(site.owner, { group: 'mensajes', email: async (to) => { line.reminders = [(await sendEstateFollowUps(to, ctx)).ok] } })
      }
    } catch (error) { line.error = error instanceof Error ? error.message : String(error) }
    out.push(line)
  }
  return out
}
