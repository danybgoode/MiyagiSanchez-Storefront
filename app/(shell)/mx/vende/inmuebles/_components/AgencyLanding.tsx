import Link from 'next/link'
import { Bricolage_Grotesque } from 'next/font/google'
import { MAX_PHOTOS } from '@/lib/estate/property'
import { SellerAcquisitionVariantTag } from '../../_components/SellerAcquisitionVariantTag'
import type { SellerAcquisitionPageConfig } from '../../_components/SellerAcquisitionSections'
import { ClaudeScene, HOMES, HeroScene, LeadsScene, PanelScene, PhotoScene, Pic, SiteScene, UploadScene } from './scenes'
import s from '../agency.module.css'

// The example agency's own typeface, only inside its drawn site. Not preloaded: the words of this page never wait for it.
const site = Bricolage_Grotesque({ subsets: ['latin'], axes: ['wdth'], display: 'swap', preload: false, variable: '--agency-type' })
const EXAMPLE = 'https://cancun-riviera-maya.miyagisanchez.com'

const PLACES = [
  { how: 'Sale al publicarla', items: [['Tu sitio', 'En español e inglés']] },
  { how: 'Con un botón', items: [['Mercado Libre', 'Con tu cuenta y tu paquete']] },
  { how: 'Con un enlace que das una vez', items: [['Trovit', ''], ['Mitula', ''], ['Nestoria', ''], ['Nuroa', ''], ['Anuncios de Meta', 'Tu catálogo de casas']] },
  { how: 'Texto y fotos listos para pegar', items: [['Inmuebles24', ''], ['Facebook', ''], ['Instagram', ''], ['WhatsApp', '']] },
] as const
const GIVE = [['page', 'Tu Excel o tu lista de propiedades'], ['media-image', 'Las fotos que descargaste de Drive'], ['chat-bubble', 'Un mensaje con los datos de la casa']] as const
const ALSO = [
  ['map-pin', 'Mapa con ubicación aproximada'], ['play', 'Video de YouTube y recorrido 360'], ['calendar', 'Apartada, vendida o en preventa'], ['internet', 'Tu propio dominio'],
  ['lock', 'Notas y dirección privadas'], ['page', 'Artículos para tu sitio'], ['chat-bubble', 'Botón de WhatsApp'], ['shield-check', 'Tu registro estatal a la vista'],
] as const

/** /mx/vende/inmuebles — drawn, not listed (Daniel, 2027-01-01): an agent should see her site, her contacts and how her photos get in. */
export default function AgencyLanding({ config }: { config: SellerAcquisitionPageConfig }) {
  const open = config.primaryCta!, h = HOMES[0]
  const cta = (id: string) => <Link href={open.href} className="btn btn-primary btn-lg" data-testid={id} prefetch={false}>{open.label}<i className="iconoir-arrow-right" aria-hidden /></Link>
  return (
    <main className={`${s.page} ${site.variable}`} data-seller-persona={config.pageId} data-seller-variant={config.variant}>
      <SellerAcquisitionVariantTag persona={config.pageId} variant={config.variant} />

      <section className={s.hero} aria-labelledby="inmuebles-hero-title"><div className={`app-shell ${s.heroIn}`}>
        <div className={s.heroWords}>
          <h1 id="inmuebles-hero-title">{config.title}</h1>
          <p>{config.lead}</p>
          <div className={s.actions}>{cta(open.testId!)}<a href="#como-se-ve" className="btn btn-secondary btn-lg">Ver un ejemplo</a></div>
          <p className={s.fine}>90 días gratis. Sin comisión por vender.</p>
        </div>
        <HeroScene />
      </div></section>

      <section id="como-se-ve" className={`app-shell ${s.sec}`} aria-labelledby="inmuebles-site">
        <div className={s.intro}><h2 id="inmuebles-site">Así se ve una inmobiliaria como la tuya</h2><p>Un sitio con tu nombre, hecho para que una casa se antoje y sea fácil preguntar por ella. Quien visita lo lee en español o en inglés.</p></div>
        <SiteScene />
        <p className={s.after}><a href={EXAMPLE} target="_blank" rel="noopener nofollow" className="btn btn-secondary">Abrir este sitio<i className="iconoir-open-new-window" aria-hidden /></a><span>Las propiedades son de ejemplo. Las personas de esta página también. Mapa: © colaboradores de OpenStreetMap.</span></p>
      </section>

      <section className={s.dark} aria-labelledby="inmuebles-leads"><div className={`app-shell ${s.sec}`}>
        <div className={s.intro}><h2 id="inmuebles-leads">Nadie que pregunte se te pierde</h2><p>Quien escribe desde tu sitio o pregunta en Mercado Libre llega solo a tu lista. A quien te llamó o te buscó por WhatsApp lo agregas tú.</p></div>
        <LeadsScene />
        <ol className={s.beats}>
          <li><i className="iconoir-mail" aria-hidden /><b>Te avisamos</b>Un correo en cuanto alguien pide informes en tu sitio.</li>
          <li><i className="iconoir-edit-pencil" aria-hidden /><b>Anotas en qué va</b>Nuevo, visita, en negociación. Con tus notas.</li>
          <li><i className="iconoir-bell" aria-hidden /><b>Te lo recordamos</b>Cada mañana, a quién quedaste de llamar.</li>
        </ol>
      </div></section>

      <section className={`app-shell ${s.sec}`} aria-labelledby="inmuebles-photos">
        <div className={s.intro}><h2 id="inmuebles-photos">Sube tus propiedades como ya las tienes</h2><p>En un Excel, en Google Drive o en tu teléfono. No tienes que acomodar nada antes de empezar.</p></div>
        <div className={s.ways}>
          <article className={s.wayBig}><div><h3>Dáselas a Claude</h3><p>Pásale tu Excel o cuéntale la casa. Él escribe la ficha en los dos idiomas, te dice qué falta y publica cuando tú digas.</p>
            <ul className={s.give}>{GIVE.map(([icon, text]) => <li key={text}><i className={`iconoir-${icon}`} aria-hidden />{text}</li>)}</ul></div><ClaudeScene /></article>
          <article className={s.way}><div><h3>Desde tu teléfono</h3><p>Elige todas las fotos de una vez. Hasta {MAX_PHOTOS} por propiedad.</p></div><UploadScene /></article>
          <article className={s.way}><div><h3>Desde tu panel</h3><p>Llena la ficha tú. Si falta algo para publicar, ahí lo ves.</p></div><PanelScene /></article>
        </div>
        <div className={s.guide}>
          <div><h3>¿Te dieron una guía para entregar fotos?</h3><p>Pide a tu fotógrafo las fotos originales, en horizontal y sin marca de agua. De lo demás nos encargamos:</p>
            <ul><li>Las hacemos ligeras, para que abran rápido.</li><li>Cada visitante recibe el tamaño de su pantalla.</li><li>Quitamos la ubicación que guarda el teléfono.</li><li>Enderezamos las que llegan de lado.</li></ul><p>¿También tienes video? Súbelo a YouTube y pega el enlace en la ficha.</p></div>
          <PhotoScene />
        </div>
      </section>

      <section className={s.sea} aria-labelledby="inmuebles-portals"><div className={`app-shell ${s.sec}`}>
        <div className={s.intro}><h2 id="inmuebles-portals">La subes una vez y la llevas a los portales</h2><p>Si cambias el precio o la apartas, tu sitio y tu anuncio de Mercado Libre cambian también.</p></div>
        <div className={s.fan}>
          <div className={s.source}><Pic name={h.pic} /><span>{h.place}</span><b>{h.title}</b><strong>{h.price}</strong></div>
          <ul className={s.places}>{PLACES.map((g) => <li key={g.how}><h3>{g.how}</h3><div>{g.items.map(([name, note]) => <span key={name}><b>{name}</b>{note && <small>{note}</small>}</span>)}</div></li>)}</ul>
        </div>
        <p className={s.fine}>Mercado Libre cobra aparte su paquete de inmuebles. Inmuebles24 no recibe anuncios de otros sistemas sin un contrato con ellos.</p>
      </div></section>

      <section className={`app-shell ${s.sec}`} aria-labelledby="inmuebles-also">
        <div className={s.intro}><h2 id="inmuebles-also">También viene incluido</h2></div>
        <ul className={s.also}>{ALSO.map(([icon, text]) => <li key={text}><i className={`iconoir-${icon}`} aria-hidden />{text}</li>)}</ul>
      </section>

      <section className={`app-shell ${s.sec} ${s.last}`} aria-labelledby="inmuebles-steps">
        <div><h2 id="inmuebles-steps">{config.stepsTitle}</h2><ol className={s.steps}>{config.steps.map((x) => <li key={x.title}><b>{x.title}</b>{x.body}</li>)}</ol></div>
        <div><h2>{config.faqTitle}</h2><div className={s.faq}>{config.faqs.map((f) => <details key={f.title}><summary>{f.title}</summary><p>{f.body}</p></details>)}</div></div>
      </section>

      <section className={s.dark} aria-labelledby="inmuebles-close"><div className={`app-shell ${s.close}`}>
        <div><h2 id="inmuebles-close">{config.closingTitle}</h2><p>{config.closingBody}</p></div>
        <div className={s.actions}>{cta(config.closingCta!.testId!)}<Link href="/mx/precios" className={s.price} prefetch={false}>Ver cuánto cuesta</Link></div>
      </div></section>
    </main>
  )
}
