import { AsyncLocalStorage } from 'node:async_hooks'
import { MARKETS, type MarketCode } from './markets'

/**
 * The country an email is about (us-board S3.2), set once where a route learns it (the order, offer or listing it
 * handles) and read by the one transport in `lib/email.ts`, so 30 senders and 60 call sites did not each need a new
 * argument. Request-scoped by construction, like the sample-send marking next to it: two requests never share it.
 *
 * Unset is Mexico, the language every sender is authored in.
 */
const store = new AsyncLocalStorage<{ market: MarketCode }>()

/** Run `fn` with every email it sends written for `market`. */
export function withEmailMarket<T>(market: MarketCode | null | undefined, fn: () => T): T {
  return market ? store.run({ market }, fn) : fn()
}

/**
 * The same, for a route that learns the country half way through: the rest of THIS request's work sends for it.
 * The money's currency is the signal (the US sells only in dollars), so a route that knows only its order can say it.
 */
export function setEmailMarketFromCurrency(currency: string | null | undefined): void {
  const market: MarketCode | null = currency?.toLowerCase() === 'usd' ? 'us' : currency ? 'mx' : null
  if (market) store.enterWith({ market })
}

export function emailMarket(): MarketCode {
  return store.getStore()?.market ?? 'mx'
}

export function emailLanguage(): 'es' | 'en' {
  return emailMarket() === 'us' ? 'en' : 'es'
}

/** A date or time in an email: in the shop's country, its language and its clock. */
export function emailDate(value: string | number | Date, options: Intl.DateTimeFormatOptions): string {
  const market = emailMarket()
  return new Date(value).toLocaleString(market === 'us' ? 'en-US' : 'es-MX', { timeZone: MARKETS[market].timezone, ...options })
}

/** Money in an email: dollars read "$12.50" in the US, pesos keep Mexico's convention. */
export function emailMoney(cents: number, currency: string): string {
  const code = currency.toUpperCase()
  return new Intl.NumberFormat(code === 'USD' ? 'en-US' : 'es-MX', { style: 'currency', currency: code }).format(cents / 100)
}
