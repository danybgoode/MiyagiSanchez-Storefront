import { notFound } from 'next/navigation'
import Link from 'next/link'
import { findLead } from '@/lib/estate/store'
import { phoneDigits } from '@/lib/estate/site'
import { requireEstate } from '../../_components/server'
import { SOURCE } from '../../_components/labels'
import When from '../../_components/When'
import LeadDesk from './LeadDesk'

export const metadata = { title: { absolute: 'Contacto — Tu inmobiliaria' } }
export const dynamic = 'force-dynamic'

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { site } = await requireEstate(`/contactos/${id}`)
  const lead = await findLead(site, id)
  if (!lead) notFound()
  const wa = lead.phone ? phoneDigits(lead.phone) : null
  const hello = lead.language === 'en' ? `Hi ${lead.name}, this is ${site.settings.agent || site.settings.name}.` : `Hola ${lead.name}, soy ${site.settings.agent || site.settings.name}.`
  const ad = [lead.origin.utm_source, lead.origin.utm_campaign].filter(Boolean).join(' · ')
  return (
    <div className="grid max-w-3xl gap-5">
      <Link href="/shop/manage/inmobiliaria" className="text-sm no-underline text-[var(--fg-muted)]">← Contactos</Link>
      <div className="grid gap-3">
        <h1 className="text-2xl font-bold leading-tight break-words">{lead.name}</h1>
        <div className="flex flex-wrap gap-2">
          {wa && <a className="btn btn-primary" href={`https://wa.me/${wa}?text=${encodeURIComponent(hello)}`} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>}
          {lead.phone && <a className="btn btn-secondary" href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}>Llamar</a>}
          {lead.email && <a className="btn btn-secondary" href={`mailto:${lead.email}`}>Escribir un correo</a>}
        </div>
      </div>
      <dl className="card-panel grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2 sm:p-5">
        {lead.phone && <div><dt className="text-[var(--fg-muted)]">Teléfono</dt><dd>{lead.phone}</dd></div>}
        {lead.email && <div><dt className="text-[var(--fg-muted)]">Correo</dt><dd className="break-all">{lead.email}</dd></div>}
        {lead.property && <div><dt className="text-[var(--fg-muted)]">Preguntó por</dt><dd><Link href={`/shop/manage/inmobiliaria/propiedades/${lead.property_id}`}>{lead.property.title}</Link></dd></div>}
        <div><dt className="text-[var(--fg-muted)]">Llegó por</dt><dd>{SOURCE[lead.source]?.label}</dd></div>
        <div><dt className="text-[var(--fg-muted)]">Fecha</dt><dd><When at={lead.created_at} time /></dd></div>
        {lead.language === 'en' && <div><dt className="text-[var(--fg-muted)]">Idioma</dt><dd>Inglés</dd></div>}
        {ad && <div><dt className="text-[var(--fg-muted)]">Anuncio</dt><dd>{ad}</dd></div>}
        {lead.message && <div className="sm:col-span-2"><dt className="text-[var(--fg-muted)]">Mensaje</dt><dd className="whitespace-pre-line">{lead.message}</dd></div>}
      </dl>
      <LeadDesk id={lead.id} stage={lead.stage} followUp={lead.follow_up_on ?? ''} suspicious={lead.suspicious} events={lead.events} />
    </div>
  )
}
