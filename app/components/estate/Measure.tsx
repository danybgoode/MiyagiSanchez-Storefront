'use client'
import { useEffect } from 'react'

type Ids = { ga4: string; ads: string; adsLabel: string; pixel: string }
type Win = Window & { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void; fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; callMethod?: unknown; loaded?: boolean; version?: string } }
const TAGS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid']

/**
 * Her own measurement (D16), started only once the page is usable, so an ad's visitor never waits for the ad's counter.
 * It also remembers, for this visit, which ad brought the person: they rarely write from the page they landed on.
 */
export default function Measure({ ids, page, property }: { ids: Ids; page: string; property?: string }) {
  useEffect(() => {
    const w = window as Win, q = new URLSearchParams(w.location.search)
    const from = Object.fromEntries(TAGS.flatMap((k) => (q.get(k) ? [[k, q.get(k)!.slice(0, 200)]] : [])))
    let sent = false
    try {
      if (Object.keys(from).length) sessionStorage.setItem('es_from', JSON.stringify(from))
      if (page === 'thanks') { sent = sessionStorage.getItem('es_sent') === '1'; sessionStorage.removeItem('es_sent') }
    } catch { /* storage off */ }
    if (!ids.ga4 && !ids.ads && !ids.pixel) return
    const load = (src: string) => { const s = document.createElement('script'); s.async = true; s.src = src; document.head.append(s) }
    const start = () => {
      if (ids.ga4 || ids.ads) {
        w.dataLayer ??= []
        // gtag reads the live `arguments` object, not an array
        w.gtag ??= function gtag() { w.dataLayer!.push(arguments) } // eslint-disable-line prefer-rest-params
        w.gtag('js', new Date())
        for (const id of [ids.ga4, ids.ads]) if (id) w.gtag('config', id)
        load(`https://www.googletagmanager.com/gtag/js?id=${ids.ga4 || ids.ads}`)
        if (property) w.gtag('event', 'view_item', { items: [{ item_id: property }] })
        if (sent) { w.gtag('event', 'generate_lead'); if (ids.ads && ids.adsLabel) w.gtag('event', 'conversion', { send_to: `${ids.ads}/${ids.adsLabel}` }) }
      }
      if (ids.pixel) {
        if (!w.fbq) {
          const fbq: NonNullable<Win['fbq']> = (...a) => { if (typeof fbq.callMethod === 'function') fbq.callMethod(...a); else fbq.queue!.push(a) }
          fbq.queue = []; fbq.loaded = true; fbq.version = '2.0'; w.fbq = fbq; (w as unknown as { _fbq: unknown })._fbq = fbq
          load('https://connect.facebook.net/en_US/fbevents.js')
        }
        w.fbq('init', ids.pixel); w.fbq('track', 'PageView')
        if (property) w.fbq('track', 'ViewContent', { content_ids: [property], content_type: 'home_listing' })
        if (sent) w.fbq('track', 'Lead')
      }
    }
    const onClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.('a[href*="wa.me/"], a[href^="tel:"]')) return
      w.gtag?.('event', 'contact'); w.fbq?.('track', 'Contact')
    }
    document.addEventListener('click', onClick)
    const timer = window.setTimeout(start, sent ? 0 : 1800)
    return () => { window.clearTimeout(timer); document.removeEventListener('click', onClick) }
  }, [ids.ga4, ids.ads, ids.adsLabel, ids.pixel, page, property])
  return null
}
