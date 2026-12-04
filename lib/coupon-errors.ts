/** The Backend's refusal reasons (`couponErrorMessage`, coupons.ts) in English; Spanish arrives already written. */
const EN: Readonly<Record<string, string>> = {
  expired: 'This code has expired.',
  depleted: 'This code has been used up.',
  inactive: 'This code isn’t available.',
  foreign_seller: 'This code isn’t for this shop.',
  foreign_product: 'This code is only for an item that isn’t in your cart.',
}

/** What the buyer reads when a discount code is refused, or (no `data`) when it could not be checked at all. */
export function couponErrorText(language: 'es' | 'en', data?: { reason?: string; message?: string }): string {
  if (language === 'es') return data ? data.message ?? 'Cupón no válido.' : 'No se pudo validar el cupón. Intenta de nuevo.'
  if (!data) return 'We couldn’t check that code. Try again.'
  return Object.hasOwn(EN, data.reason ?? '') ? EN[data.reason!] : 'That code isn’t valid.'
}
