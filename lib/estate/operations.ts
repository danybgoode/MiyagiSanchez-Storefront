import 'server-only'
/**
 * Everything an agency can do to its own business, once (real-estate-agency S2–S3). The panel's button and Claude's tool
 * call the same operation, so they cannot disagree about a rule. The site is already resolved from a session or a shop
 * credential; every operation works inside it.
 */
import { classifiedCall, type ClassifiedReply } from './ml'
import { mercadoLibreAd, postKit, sellerMissing } from './portals'
import { missingToPublish, type PropertyRow } from './property'
import { STAGES, SOURCES, STATUSES, has, type Status } from './catalog'
import { withCentres } from './cities'
import { parseLead } from './lead'
import { estateHref } from './address'
import * as store from './store'
import type { EstateSite } from './store'

export type Result = { ok: true; message: string; data?: unknown; warning?: string } | { ok: false; error: string }
type Input = Record<string, unknown>
type Operation = (site: EstateSite, input: Input) => Promise<Result>

const no = (error: string): Result => ({ ok: false, error })
export const sellerOf = (site: EstateSite) => ({ settings: site.settings, origin: store.originOf(site) })

/** What a property looks like to whoever is working on it: everything, what is missing, and where it is published. */
export function workingCopy(site: EstateSite, row: PropertyRow) {
  const missing = missingToPublish(row.data, row.photos)
  return {
    id: row.id, number: row.ref, status: row.status, status_name: STATUSES[row.status], is_example: row.is_example, featured: row.featured, ...row.data,
    photos: row.photos.length, missing_to_publish: missing, channels: row.channels,
    url: row.status === 'draft' || row.status === 'archived' ? null : `${store.originOf(site)}${estateHref('es', 'properties', row.slug)}`,
  }
}

async function withProperty(site: EstateSite, input: Input, run: (row: PropertyRow) => Promise<Result>): Promise<Result> {
  const row = await store.findProperty(site, String(input.property ?? ''))
  return row ? run(row) : no('No encontré esa propiedad.')
}

const ML_PROBLEMS: Record<string, string> = {
  ML_NOT_CONNECTED: 'Conecta primero tu cuenta de Mercado Libre.', ML_REAUTH_REQUIRED: 'Mercado Libre pide que vuelvas a conectar tu cuenta.',
  UNREACHABLE: 'Mercado Libre no respondió. Intenta de nuevo en un momento.',
}
const mlError = (r: Extract<ClassifiedReply<unknown>, { ok: false }>) => ML_PROBLEMS[r.code] ?? `Mercado Libre no aceptó el cambio: ${r.message}`

/** After a change here, the ad there. Never undoes what she did here; says plainly when the ad is behind. */
async function syncAd(site: EstateSite, row: PropertyRow, what: 'content' | 'status'): Promise<string | undefined> {
  const ad = row.channels.mercado_libre
  if (!ad?.id || ad.status === 'closed') return undefined
  const call = what === 'content'
    ? await classifiedCall<{ status: string }>(site.slug, { action: 'update', item_id: ad.id, ad: mercadoLibreAd(sellerOf(site), row) })
    : await classifiedCall<{ status: string }>(site.slug, { action: 'status', item_id: ad.id, status: row.status === 'published' ? 'active' : row.status === 'reserved' ? 'paused' : 'closed' })
  await store.setChannel(site, row, 'mercado_libre', call.ok ? { status: call.data.status, error: null } : { error: mlError(call) })
  return call.ok ? undefined : `El cambio quedó en tu sitio, pero no en Mercado Libre. ${mlError(call)}`
}

const saved = (site: EstateSite, row: PropertyRow, message: string, warning?: string): Result => ({ ok: true, message, data: workingCopy(site, row), ...(warning ? { warning } : {}) })

export const OPERATIONS = {
  save_property: async (site, input) => {
    if (input.property === undefined || input.property === '' || input.property === null) {
      const made = await store.createProperty(site, input, { featured: input.featured === true })
      return made.ok ? saved(site, made.row, `Propiedad ${made.row.ref} guardada como borrador.`) : made
    }
    return withProperty(site, input, async (row) => {
      const next = await store.updateProperty(site, row, input)
      return next.ok ? saved(site, next.row, `Propiedad ${row.ref} guardada.`, await syncAd(site, next.row, 'content')) : next
    })
  },
  set_property_status: (site, input) => withProperty(site, input, async (row) => {
    const next = await store.setPropertyStatus(site, row, input.status as Status)
    return next.ok ? saved(site, next.row, `Propiedad ${row.ref}: ${STATUSES[next.row.status].toLowerCase()}.`, await syncAd(site, next.row, 'status')) : next
  }),
  set_photos: (site, input) => withProperty(site, input, async (row) => {
    const next = await store.setPhotos(site, row, input.photos)
    return next.ok ? saved(site, next.row, 'Fotos guardadas.', await syncAd(site, next.row, 'content')) : next
  }),
  photo_link: (site, input) => withProperty(site, input, async (row) => {
    const token = await store.createPhotoLink(row)
    return token ? { ok: true, message: `Abre este enlace en el teléfono donde tienes las fotos. Funciona durante 24 horas.`, data: { url: `${store.originOf(site)}/subir/${token}`, property: row.ref } } : no('No se pudo crear el enlace. Intenta de nuevo.')
  }),
  publish_mercado_libre: (site, input) => withProperty(site, input, async (row) => {
    if (row.is_example) return no('Las propiedades de ejemplo no se publican en portales.')
    if (row.status !== 'published') return no('Publica primero la propiedad en tu sitio.')
    const missing = [...missingToPublish(row.data, row.photos), ...sellerMissing(site.settings)]
    if (missing.length) return no(`Para publicarla en Mercado Libre falta: ${missing.join(', ')}.`)
    const ad = row.channels.mercado_libre
    if (ad?.id && ad.status !== 'closed') {
      const warning = await syncAd(site, row, 'content')
      return warning ? no(warning) : { ok: true, message: 'El anuncio de Mercado Libre quedó actualizado.' }
    }
    const call = await classifiedCall<{ id: string; permalink: string | null; status: string | null; warning: string | null }>(site.slug, { action: 'publish', ad: mercadoLibreAd(sellerOf(site), row) })
    if (!call.ok) return no(mlError(call))
    const kept = await store.setChannel(site, row, 'mercado_libre', { id: call.data.id, permalink: call.data.permalink, status: call.data.status ?? 'active', error: call.data.warning })
    // A paid ad we cannot remember would be published twice. Say its number so it can be found.
    if (!kept.ok) return no(`El anuncio se publicó (${call.data.id}), pero no pudimos guardarlo aquí. No lo publiques de nuevo: avísanos.`)
    return { ok: true, message: 'Publicada en Mercado Libre.', data: { url: call.data.permalink }, ...(call.data.warning ? { warning: `Mercado Libre no aceptó la descripción: ${call.data.warning}` } : {}) }
  }),
  close_mercado_libre: (site, input) => withProperty(site, input, async (row) => {
    const ad = row.channels.mercado_libre
    if (!ad?.id) return no('Esta propiedad no está en Mercado Libre.')
    const call = await classifiedCall(site.slug, { action: 'status', item_id: ad.id, status: 'closed' })
    if (!call.ok) return no(mlError(call))
    await store.setChannel(site, row, 'mercado_libre', { status: 'closed', error: null })
    return { ok: true, message: 'Quitada de Mercado Libre.' }
  }),
  post_kit: (site, input) => withProperty(site, input, async (row) => {
    const kit = postKit(sellerOf(site), row)
    return kit ? { ok: true, message: 'Textos listos para publicar.', data: kit } : no('Completa primero el tipo, la zona y el precio.')
  }),
  update_lead: async (site, input) => {
    const next = await store.updateLead(site, String(input.lead ?? ''), input)
    return next.ok ? { ok: true, message: 'Guardado.', data: next.row } : next
  },
  add_lead: async (site, input) => {
    const parsed = parseLead({ ...input, website: '', started: 0 }, 0)
    if (!parsed.ok) return no(parsed.field === 'name' ? 'Escribe el nombre.' : parsed.field === 'email' ? 'Revisa el correo.' : 'Escribe un teléfono o un correo.')
    const { property, ...lead } = parsed.lead
    const row = property ? await store.findProperty(site, property) : null
    if (property && !row) return no('No encontré esa propiedad.')
    const source = has(SOURCES, input.source) && input.source !== 'site' && input.source !== 'mercado_libre' ? input.source : 'manual'
    const id = await store.storeLead({ ...lead, suspicious: false, site_id: site.id, property_id: row?.id ?? null, source, external_id: null })
    return id ? { ok: true, message: `${lead.name} quedó en tus contactos.`, data: { id } } : no('No se pudo guardar. Intenta de nuevo.')
  },
  delete_lead: async (site, input) => (await store.deleteLead(site, String(input.lead ?? ''))) ? { ok: true, message: 'Contacto borrado.' } : no('No se pudo borrar. Recarga la página.'),
  save_article: async (site, input) => {
    const next = await store.saveArticle(site, input)
    return next.ok ? { ok: true, message: next.row.published ? 'Artículo publicado.' : 'Artículo guardado como borrador.', data: { ...next.row, url: next.row.published ? `${store.originOf(site)}${estateHref('es', 'articles', next.row.slug)}` : null } } : next
  },
  save_site: async (site, input) => {
    if (Array.isArray(input.areas)) {
      const kept = new Set((input.areas as Array<{ key?: unknown }>).map((a) => a?.key)), rows = await store.listProperties(site)
      const lost = site.settings.areas.filter((a) => !kept.has(a.key) && rows.some((r) => r.data.zone === a.key))
      if (lost.length) return no(`Todavía tienes propiedades en ${lost.map((a) => a.name).join(', ')}. Cámbialas de zona antes de quitarla.`)
    }
    const areas = Array.isArray(input.areas) ? { areas: await withCentres(input.areas.slice(0, 40)) } : {}
    const next = await store.saveSite(site, { ...input, ...areas })
    return next.ok ? { ok: true, message: 'Los datos de tu sitio quedaron guardados.', data: next.settings } : next
  },
  new_feed_link: async (site) => (await store.replaceFeedToken(site)) ? { ok: true, message: 'Listo. Los enlaces anteriores dejaron de funcionar: entrega los nuevos.' } : no('No se pudo cambiar. Intenta de nuevo.'),
} satisfies Record<string, Operation>
export type OperationName = keyof typeof OPERATIONS
export const isOperation = (name: unknown): name is OperationName => has(OPERATIONS, name)
export const STAGE_HELP = Object.entries(STAGES).map(([k, v]) => `${k} = ${v.es}`).join(', ')
