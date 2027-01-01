'use client'
import { useSyncExternalStore } from 'react'

const never = () => () => {}
/** In the clock of whoever is looking: the server does not know it, so the day appears once the page is open. */
export default function When({ at, time = false }: { at: string; time?: boolean }) {
  const shown = useSyncExternalStore(never, () => new Date(at).toLocaleString(document.documentElement.lang || 'es-MX', { day: 'numeric', month: 'short', ...(time ? { hour: 'numeric', minute: '2-digit' } : {}) }), () => '')
  return <time dateTime={at}>{shown}</time>
}
