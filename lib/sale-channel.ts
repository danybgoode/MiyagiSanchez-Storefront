/**
 * Where an order was sold: the website's side of the backend's `lib/sale-channel.ts`. Pure.
 *
 * A label only. It comes from the visit, so it never decides a price, a payment or a permission.
 */
import type { ChannelSource } from './channel'

export type CheckoutChannel = 'marketplace' | 'custom_domain' | 'subdomain' | 'embed' | 'agent'
export type SaleChannel = CheckoutChannel | 'in_person' | 'payment_link' | 'mercadolibre'

/** A call with no page behind it is a program, not a person browsing the marketplace. */
export function checkoutChannelOf(source: ChannelSource): CheckoutChannel {
  return source === 'api' ? 'agent' : source
}

const LABEL: Record<SaleChannel, string> = {
  marketplace: 'Miyagi Sánchez',
  custom_domain: 'Dominio propio',
  subdomain: 'Tu tienda en línea',
  embed: 'Botón en otra página',
  agent: 'Agente de IA',
  in_person: 'En persona',
  payment_link: 'Cobro con link',
  mercadolibre: 'Mercado Libre',
}

/** null and anything unknown read as "not recorded", never as the marketplace. */
export function saleChannelLabel(channel: unknown): string {
  return typeof channel === 'string' && Object.hasOwn(LABEL, channel) ? LABEL[channel as SaleChannel] : 'Sin registrar'
}

/** For one order: the channels that already have their own badge, and an unrecorded one, add nothing. */
export function orderChannelNote(channel: unknown): string | null {
  return channel === 'custom_domain' || channel === 'subdomain' || channel === 'embed' || channel === 'agent' || channel === 'marketplace'
    ? LABEL[channel]
    : null
}

export interface SalesRow { channel: string | null; currency: string; orders: number; amount_cents: number }
export interface ShopSales {
  id: string
  name: string
  slug: string
  /** True when the shop's orders could not be read. */
  unavailable: boolean
  rows?: SalesRow[]
  awaiting_payment?: number
}

/** All shops together: per channel and currency, biggest first. Two currencies are never added. */
export function sumShops(shops: ShopSales[]): SalesRow[] {
  const sum = new Map<string, SalesRow>()
  for (const row of shops.flatMap((s) => s.rows ?? [])) {
    const key = `${row.channel}|${row.currency}`
    const at = sum.get(key) ?? { channel: row.channel, currency: row.currency, orders: 0, amount_cents: 0 }
    at.orders += row.orders
    at.amount_cents += row.amount_cents
    sum.set(key, at)
  }
  return [...sum.values()].sort((a, b) => b.amount_cents - a.amount_cents)
}

export const SALES_PERIODS = [7, 30, 90, 365] as const
export function readSalesPeriod(value: unknown): number {
  const n = Number(value)
  return (SALES_PERIODS as readonly number[]).includes(n) ? n : 30
}
