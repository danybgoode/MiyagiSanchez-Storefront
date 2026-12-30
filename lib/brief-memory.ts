/**
 * Remembers a «yes» for a few seconds in this process, so a busy page does not ask the database the same question on
 * every visit. Only a yes is kept: «no», «not found» and a failed lookup are asked again next time.
 */
export function briefMemory<T>({ ms, max = 2000, now = Date.now }: { ms: number; max?: number; now?: () => number }) {
  const kept = new Map<string, { value: T; until: number }>()
  return async (key: string, lookup: () => Promise<T | null>): Promise<T | null> => {
    const hit = kept.get(key)
    if (hit && hit.until > now()) return hit.value
    kept.delete(key)
    const value = await lookup()
    if (value === null) return null
    // Oldest out first: a Map keeps insertion order.
    if (kept.size >= max) kept.delete(kept.keys().next().value as string)
    kept.set(key, { value, until: now() + ms })
    return value
  }
}
