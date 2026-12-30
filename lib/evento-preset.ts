/**
 * lib/evento-preset.ts — «Evento» as ONE wizard choice (merchant-panel-gaps S2.1, D5/D6).
 *
 * Pure and next-free (a Playwright `api` spec imports it). «Evento» is a PRESET over
 * `listing_type: 'service'` with the event block and «Lugares disponibles» required — never a new
 * listing_type (that would ripple through every renderer, filter and UCP schema).
 *
 * It is an ordinary service listing whose seats are tracked Medusa inventory and which is bought through checkout.
 * Free sign-ups were retired on 2026-12-30: an event always has a price.
 */
/** `/sell?tipo=evento` preselects the Evento preset. */
export const EVENTO_TIPO = 'evento'

/** Most seats one Evento can hold. Refused above this — never silently capped. */
export const MAX_EVENT_SEATS = 100000
export const EVENT_SEATS_TOO_MANY_MESSAGE = 'Un evento puede tener hasta 100,000 lugares. Indica una cantidad menor.'

export function isEventoTipo(value: string | string[] | null | undefined): boolean {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' && v.trim().toLowerCase() === EVENTO_TIPO
}

/** Price for an Evento, in centavos: more than zero, or null. */
export function parseEventoPriceCents(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').replace(/\s/g, '')
  if (cleaned === '') return null
  const num = Number(cleaned)
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.round(num * 100)
}

export interface EventoFormInput {
  attrs: Record<string, unknown>
  seatsRaw: string
  priceRaw: string
}

function filled(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0
}

/** Required fields of the Evento preset: date, time, venue, Cupo and a price above $0. */
export function eventoErrors(input: EventoFormInput): Record<string, string> {
  const errs: Record<string, string> = {}
  if (!filled(input.attrs.event_date)) errs.event_date = 'Indica la fecha del evento.'
  if (!filled(input.attrs.event_time)) errs.event_time = 'Indica la hora del evento.'
  if (!filled(input.attrs.venue_name)) errs.venue_name = 'Indica el lugar del evento.'
  const seats = input.seatsRaw.trim()
  if (seats === '' || !/^\d+$/.test(seats)) {
    errs.seats = 'Indica cuántos lugares hay disponibles.'
  } else if (Number.parseInt(seats, 10) < 1) {
    errs.seats = 'Un evento nuevo necesita al menos 1 lugar disponible.'
  } else if (Number.parseInt(seats, 10) > MAX_EVENT_SEATS) {
    errs.seats = EVENT_SEATS_TOO_MANY_MESSAGE
  }
  if (parseEventoPriceCents(input.priceRaw) === null) {
    errs.price = 'Pon el precio de la entrada, mayor a $0.'
  }
  return errs
}
