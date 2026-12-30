/**
 * Run `task` once the page has finished loading and the browser is free (3 s at most after load).
 *
 * Google Tag Manager, Clarity and the Meta Pixel are about 550 KB. Started with the page, they competed with the main
 * photo on a phone (audit, 2026-12-30). Their queues are created at once, so an early event still arrives, later.
 */
export function afterLoad(task: () => void): void {
  const whenIdle = () => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(task, { timeout: 3_000 })
    else setTimeout(task, 1_000)
  }
  if (document.readyState === 'complete') whenIdle()
  else window.addEventListener('load', whenIdle, { once: true })
}
