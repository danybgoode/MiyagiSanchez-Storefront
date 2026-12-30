/**
 * Run at most `limit` jobs at once and share one job between identical requests.
 *
 * The site runs on two processors shared with other projects. When the home page rotated, every new photo was resized
 * at the same moment, they starved each other, and some never arrived (audit, 2026-12-30: 6 of 30 took over 15 s).
 */
export function createImageQueue<T>(limit: number) {
  const inFlight = new Map<string, Promise<T>>()
  const waiting: Array<() => void> = []
  let running = 0

  async function slot(job: () => Promise<T>): Promise<T> {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve))
    else running++
    try {
      return await job()
    } finally {
      // Hand the slot straight to the next waiter, so `running` never dips and lets a newcomer jump in.
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }

  return function run(key: string, job: () => Promise<T>): Promise<T> {
    const existing = inFlight.get(key)
    if (existing) return existing
    const started = slot(job).finally(() => inFlight.delete(key))
    inFlight.set(key, started)
    return started
  }
}
