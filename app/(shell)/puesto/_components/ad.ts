import type { PuestoMode, RatePeriod } from '@/lib/puesto'

/** The ad the /puesto flow writes, previews and publishes (kept in localStorage across the sign-up). */
export type PuestoAd = {
  title: string
  description: string
  category: string
  mode: PuestoMode
  price: string
  ratePeriod: RatePeriod
  imageUrl: string | null
}

export const MODE_LABEL: Record<PuestoMode, string> = { vender: 'Vendo', rentar: 'Rento', pedido: 'Sobre pedido' }
export const PERIOD_LABEL: Record<RatePeriod, string> = { dia: 'día', semana: 'semana', mes: 'mes' }

/** The same two rules `/api/puesto/publish` validates, said BEFORE the tap so a grey button is never a mystery. */
export const titleReady = (ad: PuestoAd) => ad.title.trim().length >= 5
export const priceReady = (ad: PuestoAd) => Number(ad.price) >= 2

/** «$2,800», «$350 por día», «Desde $120» — the price line the listing page and the done card show. */
export function priceText(ad: PuestoAd): string {
  const n = Number(ad.price)
  const p = Number.isFinite(n) && n > 0 ? `$${n.toLocaleString('es-MX')}` : '$—'
  return ad.mode === 'rentar' ? `${p} por ${PERIOD_LABEL[ad.ratePeriod]}` : ad.mode === 'pedido' ? `Desde ${p}` : p
}
