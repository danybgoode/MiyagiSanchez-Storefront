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
import { UNKNOWN_AD, adNumber, adProblem, adState, hasEnded, mayExist } from './ml-state'
import { inviteAlerts } from './alerts'
import { waitingEmails } from './site'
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

type Refused = Extract<ClassifiedReply<unknown>, { ok: false }>
const mlError = (r: Refused) => { console.error('[estate] mercado libre', r.code, r.message); return adProblem(r.code, r.message) }
/** A refused change may mean the ad ended over there. Ask, and remember the truth, so the property can be published again. */
async function endedThere(site: EstateSite, id: string, r: Refused): Promise<boolean> {
  if (r.code === 'UNREACHABLE' || r.code === 'ML_UNAVAILABLE' || r.code === 'ML_REAUTH_REQUIRED' || r.code === 'ML_NOT_CONNECTED') return false
  const now = await classifiedCall<{ status: string }>(site.slug, { action: 'read', item_id: id })
  return hasEnded(now)
}

/** After a change here, the ad there. Never undoes what she did here; says plainly when the ad is behind. */
async function syncAd(site: EstateSite, row: PropertyRow, what: 'content' | 'status'): Promise<string | undefined> {
  const ad = row.channels.mercado_libre, state = adState(ad)
  if (state === 'unknown') return what === 'status' ? UNKNOWN_AD : undefined
  if (state !== 'live') return undefined
  const call = what === 'content'
    ? await classifiedCall<{ status: string; warning?: string | null }>(site.slug, { action: 'update', item_id: ad!.id, ad: mercadoLibreAd(sellerOf(site), row) })
    : await classifiedCall<{ status: string; warning?: string | null }>(site.slug, { action: 'status', item_id: ad!.id, status: row.status === 'published' ? 'active' : row.status === 'reserved' ? 'paused' : 'closed' })
  if (call.ok) {
    const error = call.data.warning ? adProblem('description', call.data.warning) : null
    await store.setAd(site, row, ad!.id!, { status: call.data.status, error })
    return error ?? undefined
  }
  if (await endedThere(site, ad!.id!, call)) {
    await store.setAd(site, row, ad!.id!, { status: 'closed', error: null })
    return row.status === 'published' ? 'El anuncio ya había terminado en Mercado Libre. Si quieres que siga ahí, publícala de nuevo.' : undefined
  }
  const error = mlError(call)
  await store.setAd(site, row, ad!.id!, { error })
  return `El cambio quedó en tu sitio, pero no en Mercado Libre. ${error}`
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
    const next = await store.setPhotos(site, row, input.photos, input.removed)
    return next.ok ? saved(site, next.row, 'Fotos guardadas.', await syncAd(site, next.row, 'content')) : next
  }),
  photo_link: (site, input) => withProperty(site, input, async (row) => {
    const token = await store.createPhotoLink(row)
    return token ? { ok: true, message: `Abre este enlace en el teléfono donde tienes las fotos. Funciona durante 24 horas.`, data: { url: `${store.originOf(site)}/subir/${token}`, upload_url: `${store.originOf(site)}/api/estate/upload/${token}`, property: row.ref } } : no('No se pudo crear el enlace. Intenta de nuevo.')
  }),
  publish_mercado_libre: (site, input) => withProperty(site, input, async (row) => {
    if (row.is_example) return no('Las propiedades de ejemplo no se publican en portales.')
    if (row.status !== 'published') return no('Publica primero la propiedad en tu sitio.')
    const missing = [...missingToPublish(row.data, row.photos), ...sellerMissing(site.settings)]
    if (missing.length) return no(`Para publicarla en Mercado Libre falta: ${missing.join(', ')}.`)
    const state = adState(row.channels.mercado_libre)
    if (state === 'working') return no('Ya se está publicando. Espera un momento y recarga la página.')
    if (state === 'unknown') return no(UNKNOWN_AD)
    if (state === 'live') {
      const warning = await syncAd(site, row, 'content')
      return warning ? no(warning) : { ok: true, message: 'El anuncio de Mercado Libre quedó actualizado.' }
    }
    // Taken before the call, and only by one: two presses, or she and Claude at once, must not pay for two ads.
    const mine = await store.setChannel(site, row, 'mercado_libre', { id: undefined, permalink: undefined, status: 'publishing', error: null }, true)
    if (!mine.ok) return mine
    const call = await classifiedCall<{ id: string; permalink: string | null; status: string | null; warning: string | null }>(site.slug, { action: 'publish', ad: mercadoLibreAd(sellerOf(site), row) })
    if (!call.ok) {
      const error = mayExist(call.code) ? UNKNOWN_AD : mlError(call)
      await store.setChannel(site, mine.row, 'mercado_libre', { status: mayExist(call.code) ? 'unknown' : 'none', error })
      return no(error)
    }
    const problem = call.data.warning ? adProblem('description', call.data.warning) : null
    const kept = await store.setChannel(site, mine.row, 'mercado_libre', { id: call.data.id, permalink: call.data.permalink, status: call.data.status ?? 'active', error: problem })
    // It stays «publishing», which becomes «unknown»: nothing can publish it again until somebody gives this number.
    if (!kept.ok) return no(`El anuncio se publicó con el número ${call.data.id}, pero no pudimos guardarlo aquí. No lo publiques de nuevo: recarga en unos minutos y pega ese número en la propiedad.`)
    // Sold or edited while Mercado Libre was answering: the ad follows.
    const edited = JSON.stringify([kept.row.data, kept.row.photos]) !== JSON.stringify([row.data, row.photos])
    const late = kept.row.status !== 'published' ? await syncAd(site, kept.row, 'status') : edited ? await syncAd(site, kept.row, 'content') : undefined
    const warning = [problem, late].filter(Boolean).join(' ')
    return { ok: true, message: 'Publicada en Mercado Libre.', data: { url: call.data.permalink }, ...(warning ? { warning } : {}) }
  }),
  /** She looked at Mercado Libre: here is the ad, or there is none. */
  resolve_mercado_libre: (site, input) => withProperty(site, input, async (row) => {
    if (adState(row.channels.mercado_libre) !== 'unknown') return no('No hay nada pendiente de revisar en Mercado Libre.')
    if (input.not_there === true) {
      const freed = await store.setChannel(site, row, 'mercado_libre', { status: 'none', error: null }, true)
      return freed.ok ? { ok: true, message: 'Listo. Ya puedes publicarla de nuevo.' } : freed
    }
    const id = adNumber(input.ad)
    if (!id) return no('Pega el enlace del anuncio o su número, que empieza con MLM.')
    if ((await store.listProperties(site)).some((p) => p.id !== row.id && p.channels.mercado_libre?.id === id)) return no('Ese anuncio ya es de otra de tus propiedades.')
    const call = await classifiedCall<{ id: string; permalink: string | null; status: string }>(site.slug, { action: 'read', item_id: id })
    if (!call.ok) return no(call.code === 'NOT_HERS' || mayExist(call.code) ? mlError(call) : 'No encontramos ese anuncio en Mercado Libre. Revisa el número.')
    const kept = await store.setChannel(site, row, 'mercado_libre', { id, permalink: call.data.permalink, status: call.data.status, error: null }, true)
    if (!kept.ok) return kept
    // Changed or sold while nobody knew about the ad: now it follows.
    const warning = await syncAd(site, kept.row, kept.row.status === 'published' ? 'content' : 'status')
    return { ok: true, message: 'Listo. Este es el anuncio de la propiedad.', ...(warning ? { warning } : {}) }
  }),
  close_mercado_libre: (site, input) => withProperty(site, input, async (row) => {
    const ad = row.channels.mercado_libre, state = adState(ad)
    if (state === 'working' || state === 'unknown') return no(UNKNOWN_AD)
    if (state !== 'live') return no('Esta propiedad no está en Mercado Libre.')
    const call = await classifiedCall(site.slug, { action: 'status', item_id: ad!.id, status: 'closed' })
    if (!call.ok && !(await endedThere(site, ad!.id!, call))) return no(mlError(call))
    await store.setAd(site, row, ad!.id!, { status: 'closed', error: null })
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
    if (!next.ok) return next
    const waiting = input.lead_emails === undefined ? [] : waitingEmails(next.settings)
    const failed = waiting.length ? await inviteAlerts(site, next.settings.name, waiting) : []
    return {
      ok: true, data: next.settings, message: waiting.length ? 'Guardado. Mandamos un correo a cada dirección nueva para que confirme.' : 'Los datos de tu sitio quedaron guardados.',
      ...(failed.length ? { warning: `Se guardó, pero no pudimos escribirle a ${failed.join(', ')}. Guarda de nuevo más tarde.` } : {}),
    }
  },
  new_feed_link: async (site) => (await store.replaceFeedToken(site)) ? { ok: true, message: 'Listo. Los enlaces anteriores dejaron de funcionar: entrega los nuevos.' } : no('No se pudo cambiar. Intenta de nuevo.'),
} satisfies Record<string, Operation>
export type OperationName = keyof typeof OPERATIONS
export const isOperation = (name: unknown): name is OperationName => has(OPERATIONS, name)
export const STAGE_HELP = Object.entries(STAGES).map(([k, v]) => `${k} = ${v.es}`).join(', ')
