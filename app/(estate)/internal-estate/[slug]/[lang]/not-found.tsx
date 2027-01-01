'use client'
import { useParams } from 'next/navigation'
import { SITE_COPY } from '@/lib/estate/copy'
import { estateHref } from '@/lib/estate/address'

export default function EstateNotFound() {
  const lang = useParams<{ lang?: string }>()?.lang === 'en' ? 'en' : 'es'
  const t = SITE_COPY[lang]
  return (
    <main className="es-missing">
      <h1>{t.missing.title}</h1><p>{t.missing.lead}</p>
      <a className="es-btn" href={estateHref(lang, 'properties')}>{t.home.see}</a>
    </main>
  )
}
