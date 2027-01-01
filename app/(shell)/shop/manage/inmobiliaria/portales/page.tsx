import Link from 'next/link'
import SellerPageHeader from '@/components/seller/SellerPageHeader'
import { Banner } from '@/components/feedback/Banner'
import { classifiedCall } from '@/lib/estate/ml'
import { sellerMissing } from '@/lib/estate/portals'
import { advertisable } from '@/lib/estate/property'
import { listProperties, originOf } from '@/lib/estate/store'
import { requireEstate } from '../_components/server'
import { Section } from '../_components/fields'
import { FeedLink, NewLinks } from './Links'

export const metadata = { title: { absolute: 'Portales — Tu inmobiliaria' } }
export const dynamic = 'force-dynamic'

export default async function PortalsPage() {
  const { site } = await requireEstate('/portales')
  const [rows, ml] = await Promise.all([listProperties(site), classifiedCall<{ connected: boolean; nickname: string | null }>(site.slug, { action: 'connection' })])
  const ready = advertisable(rows), onMl = rows.filter((r) => r.channels.mercado_libre?.id && r.channels.mercado_libre.status !== 'closed')
  const missing = sellerMissing(site.settings), feed = (name: string) => `${originOf(site)}/api/estate/feeds/${name}?k=${site.feed_token}`
  return (
    <div className="grid max-w-3xl gap-5">
      <SellerPageHeader className="!mb-0" title="Portales" meta={<p className="text-sm text-[var(--fg-muted)]"><span>Propiedades listas para anunciar:</span> {ready.length}</p>} />
      {missing.length > 0 && <Banner variant="warning"><span>Los portales piden un teléfono y un correo para que te busquen.</span>{' '}<Link href="/shop/manage/inmobiliaria/sitio">Completar mis datos</Link></Banner>}
      <Section title="Mercado Libre" lead="Publicas desde la ficha de cada propiedad. Si cambias el precio o la vendes, el anuncio cambia solo, y quien pregunte ahí llega a tus contactos.">
        {!ml.ok ? <Banner variant="warning">No pudimos revisar tu cuenta de Mercado Libre. Intenta de nuevo en un momento.</Banner>
          : ml.data.connected ? <p className="text-sm"><span>Cuenta conectada:</span> <strong>{ml.data.nickname}</strong>. <span>Anuncios:</span> {onMl.length}</p>
          : <div className="grid gap-3"><p className="text-sm">Necesitas una cuenta de Mercado Libre con un paquete de inmuebles contratado. Ellos lo cobran aparte.</p><div><Link href="/shop/manage/mercadolibre" className="btn btn-primary">Conectar mi cuenta</Link></div></div>}
      </Section>
      <Section title="Trovit, Mitula, Nestoria y Nuroa" lead="Un solo enlace, gratis. Mándalo una vez a hola@proppit.mx, di que es de tu inmobiliaria, y ellos leen tus propiedades todos los días.">
        <FeedLink url={feed('proppit.xml')} />
      </Section>
      <Section title="Anuncios de Facebook e Instagram" lead="Para quien lleva tus campañas: en el administrador de Meta se agrega como catálogo de viviendas, con lectura diaria.">
        <FeedLink url={feed('meta.csv')} />
      </Section>
      <Section title="Inmuebles24, Lamudi, Facebook e Instagram" lead="Estos portales no dejan publicar desde fuera sin un contrato con ellos. En la ficha de cada propiedad tienes los textos y las fotos listos para pegar." />
      <NewLinks />
    </div>
  )
}
