/** Enough to catch a typo before charging: the confirmation and the order link go to this address. */
export function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>.]{2,}$/.test(value.trim())
}
