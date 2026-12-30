import { redirect } from 'next/navigation'
import { getDictionary, normalizeLocale } from '@/lib/dictionary'
import { resolveCurrentSeller } from '@/lib/current-seller'
import { getTicketRoster } from '@/lib/paid-event-tickets'
import { SellerBreadcrumb } from '../../SellerBreadcrumb'
import EventRosterClient from './EventRosterClient'

export const metadata = { title: 'Asistencia - Eventos' }
export const dynamic = 'force-dynamic'

/** Who bought a ticket for one event listing, and the door check-in. `id` is the listing's Medusa product id. */
export default async function EventRosterPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ lang?: string }>
}) {
  const [{ id }, { lang }] = await Promise.all([params, searchParams])
  const dict = await getDictionary(normalizeLocale(lang))
  if (!(await resolveCurrentSeller())) redirect('/sell')
  const roster = await getTicketRoster(id)

  return (
    <main>
      <div className="max-w-5xl mx-auto px-4 pt-8">
        <SellerBreadcrumb
          crumbs={[
            { label: dict.events.seller.breadcrumbHome, href: '/shop/manage' },
            { label: 'Catálogo', href: '/shop/manage/catalogo' },
            { label: dict.events.seller.roster, href: null },
          ]}
        />
      </div>
      <EventRosterClient eventId={id} ui={dict.events.seller} initialRoster={roster} />
    </main>
  )
}
