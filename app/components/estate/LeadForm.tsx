'use client'
import { useRef, useState } from 'react'
import type { Lang } from '@/lib/estate/catalog'
import { estateHref } from '@/lib/estate/address'
import { SITE_COPY } from '@/lib/estate/copy'

const TAGS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'] as const
const FIELD = { name: 'name', contact: 'phone', email: 'email' } as const
type Problem = keyof (typeof SITE_COPY)['es']['form']['errors']

/** Enquiry: a name and one way to answer. The page it came from and the ad that brought it travel along. */
export default function LeadForm({ site, lang, property }: { site: string; lang: Lang; property?: { id: string; title: string } }) {
  const t = SITE_COPY[lang].form
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)
  const started = useRef(0)
  const begin = () => { started.current ||= Date.now() }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget, v = Object.fromEntries(new FormData(form)) as Record<string, string>
    const fail = (p: Problem) => {
      setProblem(p); setBusy(false)
      if (p in FIELD) (form.elements.namedItem(FIELD[p as keyof typeof FIELD]) as HTMLInputElement | null)?.focus()
    }
    if (!v.name.trim()) return fail('name')
    if (!v.email.trim() && v.phone.replace(/\D/g, '').length < 8) return fail('contact')
    setBusy(true); setProblem(null)
    let tags: Record<string, string> = {}
    try { tags = JSON.parse(sessionStorage.getItem('es_from') ?? '{}') } catch { /* private window: the enquiry still goes */ }
    const q = new URLSearchParams(window.location.search)
    for (const k of TAGS) if (q.get(k)) tags[k] = q.get(k)!
    try {
      const res = await fetch('/api/estate/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...tags, ...v, site, language: lang, property: property?.id, page: window.location.pathname, started: started.current }) })
      if (res.ok) {
        try { sessionStorage.setItem('es_sent', '1') } catch { /* counted only when it can be counted once */ }
        window.location.assign(estateHref(lang, 'thanks'))
        return
      }
      const body = (await res.json().catch(() => ({}))) as { field?: string }
      fail(res.status === 429 ? 'wait' : body.field && body.field in FIELD ? (body.field as Problem) : 'fail')
    } catch { fail('fail') }
  }

  const bad = (name: string) => problem !== null && problem in FIELD && FIELD[problem as keyof typeof FIELD] === name
  const aria = (name: string) => (bad(name) ? { 'aria-invalid': true, 'aria-describedby': 'es-problem' } : {})
  return (
    <form className="es-form" onSubmit={submit} onFocus={begin} noValidate>
      <label><span>{t.name}</span><input name="name" autoComplete="name" maxLength={120} required {...aria('name')} /></label>
      <div className="es-form__two">
        <label><span>{t.phone}</span><input name="phone" type="tel" autoComplete="tel" maxLength={40} {...aria('phone')} /></label>
        <label><span>{t.email}</span><input name="email" type="email" autoComplete="email" maxLength={254} {...aria('email')} /></label>
      </div>
      <p className="es-form__hint">{t.hint}</p>
      <label><span>{t.message} <small>({t.optional})</small></span><textarea name="message" rows={3} maxLength={4000} defaultValue={property ? t.messageAbout(property.title) : ''} placeholder={t.messagePlaceholder} /></label>
      <label className="es-form__trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      {problem && <p className="es-form__problem" id="es-problem" role="alert">{t.errors[problem]}</p>}
      <button className="es-btn" type="submit" disabled={busy}>{busy ? t.sending : t.send}</button>
      <p className="es-form__privacy">{t.privacy} <a href={estateHref(lang, 'privacy')}>{t.privacyLink}</a></p>
    </form>
  )
}
