/**
 * What we know about a property's ad on Mercado Libre, decided without a network (D11).
 *
 * Every ad is paid for. So «we do not know whether it exists» is its own state: while it lasts nobody can publish again,
 * and a person ends it by looking at Mercado Libre and giving the ad's link, or saying there is none.
 */
import type { ChannelState } from './property'

export type AdState = 'none' | 'working' | 'unknown' | 'live'
/** Longer than the whole call can take, so an older «publishing» is a call that died without an answer. */
const WORKING_MS = 2 * 60_000

export function adState(ad: ChannelState | null | undefined, now = Date.now()): AdState {
  if (ad?.status === 'publishing') return now - Date.parse(ad.at ?? '') < WORKING_MS ? 'working' : 'unknown'
  if (ad?.status === 'unknown') return 'unknown'
  return ad?.id && ad.status !== 'closed' ? 'live' : 'none'
}

/** Mercado Libre may have created the ad: it did not answer, or answered something we cannot read. */
export const mayExist = (code: string): boolean => code === 'ML_OUTCOME_UNKNOWN' || code === 'UNREACHABLE'
export const UNKNOWN_AD = 'Mercado Libre no confirmó si el anuncio se publicó. Revisa tus publicaciones ahí antes de intentar de nuevo, para no pagar dos veces.'

export type ClassifiedReply<T> = { ok: true; data: T } | { ok: false; code: string; message: string }
/** A success we cannot read, or a published ad without its number, is not a success: nobody knows what happened. */
export function readReply<T>(action: unknown, ok: boolean, body: unknown): ClassifiedReply<T> {
  const b = body && typeof body === 'object' ? (body as { id?: unknown; code?: string; message?: string }) : null
  if (!ok) return { ok: false, code: b?.code ?? 'UNREACHABLE', message: b?.message ?? '' }
  if (!b || (action === 'publish' && !adNumber(b.id))) return { ok: false, code: 'UNREACHABLE', message: '' }
  return { ok: true, data: b as T }
}
/** Only Mercado Libre saying «closed» ends an ad. One we cannot see from the connected account may still be running, and paid. */
export const hasEnded = (read: ClassifiedReply<{ status: string }>): boolean => read.ok && read.data.status === 'closed'

/** The number in an ad's link or as she reads it: «MLM-1234567890-casa…» → MLM1234567890. */
export function adNumber(raw: unknown): string | null {
  const m = /MLM-?(\d{6,15})(?!\d)/i.exec(String(raw ?? ''))
  return m ? `MLM${m[1]}` : null
}

const BY_CODE: Record<string, string> = {
  ML_NOT_CONNECTED: 'Conecta primero tu cuenta de Mercado Libre.', ML_REAUTH_REQUIRED: 'Mercado Libre pide que vuelvas a conectar tu cuenta.',
  UNREACHABLE: 'Mercado Libre no respondió. Intenta de nuevo en un momento.', ML_UNAVAILABLE: 'Mercado Libre no respondió. Intenta de nuevo en un momento.',
  ML_OUTCOME_UNKNOWN: UNKNOWN_AD, NOT_HERS: 'Ese anuncio no es de la cuenta de Mercado Libre que tienes conectada.',
}
const BY_WORDS: Array<[RegExp, string]> = [
  [/quota|package|promotion_pack|listing[_ ]type|available[_ ]listings/i, 'Tu cuenta de Mercado Libre no tiene lugares en un paquete de inmuebles. Contrátalo en Mercado Libre y vuelve a publicar.'],
  [/picture|image/i, 'Mercado Libre no aceptó las fotos. Revisa que se vean bien y vuelve a intentar.'],
  [/description|plain_text/i, 'Mercado Libre no aceptó la descripción. Quita teléfonos, correos y enlaces.'],
  [/seller_contact|phone|email/i, 'Mercado Libre no aceptó el teléfono o el correo. Revísalos en «Mi sitio».'],
  [/location|city|neighborhood|latitude/i, 'Mercado Libre no aceptó la ubicación. Revisa la zona y el punto en el mapa.'],
  [/price/i, 'Mercado Libre no aceptó el precio.'], [/title/i, 'Mercado Libre no aceptó el título.'],
]
/** Their words are English and written for programmers: she reads what to do, and the log keeps the original. */
export function adProblem(code: string, message = ''): string {
  return BY_CODE[code] ?? BY_WORDS.find(([re]) => re.test(message))?.[1] ?? BY_WORDS.find(([re]) => re.test(code))?.[1] ?? 'Mercado Libre no aceptó el cambio. Revisa los datos de la propiedad y vuelve a intentar.'
}
