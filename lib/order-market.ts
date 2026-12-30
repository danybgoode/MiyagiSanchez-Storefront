import type { MarketCode } from './markets'

/** An order's market: the one stamped on it, else the one its money belongs to. */
export function orderMarket(stamped: unknown, currency: string): MarketCode {
  if (stamped === 'mx' || stamped === 'us') return stamped
  return currency.toLowerCase() === 'usd' ? 'us' : 'mx'
}
