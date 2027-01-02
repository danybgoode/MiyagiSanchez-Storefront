/**
 * The pictures of the agencies' page: drawn in HTML from the real product (the example agency's site, the panel, a chat), so they
 * stay sharp at any size and weigh almost nothing. Each one is ONE image to a screen reader, named by its `label`.
 * The homes are the example agency's own; the people are invented, and the page says so.
 */
import type { ReactNode } from 'react'
import { COAST, COAST_AREAS } from '@/lib/estate/coast'
import s from '../agency.module.css'

const photo = (name: string, w: 640 | 1200 | 1920 = 640) => `/estate/fotos/${name}-${w}.webp`
export function Pic({ name, className, eager, w = 640 }: { name: string; className?: string; eager?: boolean; w?: 640 | 1200 }) {
  // eslint-disable-next-line @next/next/no-img-element -- already cut to size on disk
  return <img src={photo(name, w)} alt="" width={w} height={Math.round(w * 2 / 3)} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding="async" className={`${s.pic} ${className ?? ''}`} />
}
const Icon = ({ name }: { name: string }) => <i className={`iconoir-${name}`} aria-hidden />
function Scene({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <div role="img" aria-label={label} className={className}>{children}</div>
}
const Window = ({ address, className, children }: { address: string; className?: string; children: ReactNode }) => (
  <div className={`${s.window} ${className ?? ''}`}><div className={s.bar}><i /><i /><i /><span>{address}</span></div>{children}</div>
)
const AGENCY = 'cancun-riviera-maya.miyagisanchez.com'

export const HOMES = [
  { ref: 101, pic: 'casa-alberca', title: 'Casa con alberca cerca de la Quinta Avenida', place: 'Centro, Playa del Carmen', price: '$9,800,000 MXN', facts: '3 recámaras · 3.5 baños · 245 m²' },
  { ref: 102, pic: 'alberca-palmas', title: 'Departamento con vista a la laguna', place: 'Zona Hotelera', price: '$7,450,000 MXN', facts: '2 recámaras · 2 baños · 132 m²' },
  { ref: 103, pic: 'terraza-alberca', title: 'Villa entre la selva, con cocina al jardín', place: 'Aldea Zamá, Tulum', price: '$12,900,000 MXN', facts: '4 recámaras · 4 baños · 280 m²' },
] as const

function Coast() {
  const has = ['playa-del-carmen', 'zona-hotelera', 'puerto-morelos'] // the ones whose names fit the drawing
  return (
    <svg viewBox="110 90 450 480" preserveAspectRatio="xMaxYMid slice" className={s.coast} aria-hidden>
      <path d={COAST.main} /><path d={COAST.cozumel} /><path d={COAST.isla} />
      {COAST_AREAS.filter((a) => has.includes(a.key)).map((a) => <g key={a.key}><circle cx={a.x} cy={a.y} r="7" /><text x={a.x + 15} y={a.y + 6}>{a.name}</text></g>)}
    </svg>
  )
}

export function HeroScene() {
  return (
    <Scene className={s.hero3} label="El sitio de la inmobiliaria de ejemplo en una computadora. Encima, el aviso de que una persona pide informes de una casa y la lista de a quién llamar hoy.">
      <Window address={AGENCY} className={s.heroWindow}>
        <div className={s.site}>
          <div className={s.siteHead}><b>Cancun &amp; Riviera Maya<br />Real Estate</b><span>Propiedades</span><span>Contacto</span><span>English</span><em>Escríbenos</em></div>
          <div className={s.siteHome}>
            <div><strong>Propiedades en venta en Cancún y la Riviera Maya</strong><div className={s.siteLead}><Pic name="casa-alberca" w={1200} eager /><small>Ejemplo</small></div></div>
            <Coast />
          </div>
        </div>
      </Window>
      <div className={`${s.float} ${s.ping}`}><span className={s.face}>LM</span><div><b>Laura Méndez pide informes</b><span>Casa con alberca cerca de la Quinta Avenida</span></div></div>
      <div className={`${s.float} ${s.today}`}><b>Hoy te toca llamar a</b><ul><li>Laura Méndez<span>Nuevo</span></li><li>Tom Becker<span>Visita</span></li><li>Jorge Ruiz<span>En negociación</span></li></ul></div>
    </Scene>
  )
}

export function SiteScene() {
  const h = HOMES[0]
  return (
    <Scene className={s.siteScene} label="La página de una casa en la computadora, con fotos, precio, datos y botón para pedir informes, y el mismo sitio en inglés en un teléfono.">
      <Window address={`${AGENCY}/propiedades`}>
        <div className={s.site}>
          <div className={s.siteHead}><b>Cancun &amp; Riviera Maya<br />Real Estate</b><span>Propiedades</span><span>Contacto</span><span>English</span><em>Escríbenos</em></div>
          <div className={s.gallery}><Pic name="casa-alberca" w={1200} /><Pic name="sala-amplia" /><Pic name="cocina-blanca" /></div>
          <div className={s.sheet}>
            <div><span>{h.place}</span><strong>{h.title}</strong><span>{h.facts}</span></div>
            <div><strong>{h.price}</strong><em>Pide informes o agenda tu visita</em></div>
          </div>
        </div>
      </Window>
      <div className={s.phone}>
        <div className={s.site}>
          <div className={s.siteHead}><b>Cancun &amp; Riviera Maya<br />Real Estate</b><span className={s.keep}>Español</span></div>
          {[['alberca-palmas', 'Zona Hotelera', 'Condo overlooking the lagoon', '$7,450,000 MXN'], ['terraza-alberca', 'Aldea Zamá, Tulum', 'Villa in the jungle', '$12,900,000 MXN']].map(([pic, place, title, price]) => (
            <div key={pic} className={s.card}><Pic name={pic} /><span>{place}</span><strong>{title}</strong><b>{price}</b></div>
          ))}
        </div>
      </div>
    </Scene>
  )
}

const NAV = [['user', 'Contactos'], ['home-simple', 'Propiedades'], ['megaphone', 'Portales'], ['page', 'Artículos'], ['settings', 'Mi sitio']] as const
function Panel({ on, children }: { on: string; children: ReactNode }) {
  return (
    <Window address="miyagisanchez.com" className={s.panelWindow}>
      <div className={s.panel}><div className={s.nav}>{NAV.map(([icon, name]) => <span key={name} className={name === on ? s.on : undefined}><Icon name={icon} />{name}{name === 'Contactos' && <b>2</b>}</span>)}</div><div className={s.room}>{children}</div></div>
    </Window>
  )
}
const LEADS = [
  ['Laura Méndez', 'Casa con alberca cerca de la Quinta Avenida', 'Tu sitio', 'Nuevo', 'new'],
  ['Tom Becker', 'Villa entre la selva, con cocina al jardín', 'Tu sitio', 'Visita', 'mid'],
  ['Jorge Ruiz', 'Departamento con vista a la laguna', 'Mercado Libre', 'En negociación', 'hot'],
  ['Ana Sofía Lara', 'Casa con alberca cerca de la Quinta Avenida', 'WhatsApp', 'Contactado', 'mid'],
] as const

export function LeadsScene() {
  return (
    <Scene className={s.leadsScene} label="El panel de contactos: cada persona con la propiedad que le interesa, de dónde llegó y en qué va. Al lado, la ficha de una persona con sus notas y un recordatorio.">
      <Panel on="Contactos">
        <strong className={s.h}>Contactos</strong>
        <div className={s.chips}>{['Todos', 'Nuevo', 'Contactado', 'Visita', 'En negociación', 'Compró'].map((c, i) => <span key={c} className={i ? undefined : s.on}>{c}</span>)}</div>
        {LEADS.map(([name, home, from, stage, tone], i) => (
          <div key={name} className={s.lead}><div><b>{name}</b><span>{home}</span></div><div>{i === 0 && <em className={s.due}>Te toca hoy</em>}<em className={s[tone]}>{stage}</em><span>{from}</span></div></div>
        ))}
      </Panel>
      <div className={`${s.float} ${s.person}`}>
        <div className={s.who}><span className={s.face}>TB</span><div><b>Tom Becker</b><span>Escribe en inglés</span></div></div>
        <div className={s.chips}><span>Contactado</span><span className={s.on}>Visita</span><span>En negociación</span></div>
        <p>Viene en febrero con su esposa. Busca cuatro recámaras y jardín.</p>
        <div className={s.remind}><Icon name="bell" />Recordarme el jueves</div>
      </div>
    </Scene>
  )
}

export function ClaudeScene() {
  return (
    <Scene className={s.chat} label="Una plática con Claude: la persona le da un Excel y unas fotos descargadas de Google Drive, y Claude guarda las propiedades, avisa qué falta y pregunta antes de publicar.">
      <div className={s.me}><div className={s.file}><Icon name="page" /><div><b>propiedades.xlsx</b><span>6 renglones</span></div></div>Súbeme estas seis, por favor.</div>
      <div className={s.claude}>Guardé las seis como borrador, en español y en inglés. A la 104 le falta el precio. ¿Tienes las fotos?</div>
      <div className={s.me}>Están en mi Google Drive.</div>
      <div className={s.claude}>Descárgalas de Drive y súbelas en este enlace. Abre en tu teléfono o en tu computadora.<div className={s.file}><Icon name="media-image-plus" /><div><b>Fotos de la 101</b><span>Casa con alberca</span></div></div></div>
      <div className={s.me}><div className={s.thumbs}><Pic name="casa-alberca" /><Pic name="sala-amplia" /><Pic name="cocina-blanca" /><span>+9</span></div>Ya quedaron.</div>
      <div className={s.claude}>La 101 tiene todo. ¿Confirmas que el dueño te dio permiso por escrito y la publico?</div>
    </Scene>
  )
}

export function UploadScene() {
  return (
    <Scene className={s.upload} label="La página para subir fotos en un teléfono: ocho de doce fotos ya subieron, y la primera es la portada.">
      <div className={s.phone}><div className={s.up}>
        <strong>Casa con alberca cerca de la Quinta Avenida</strong><span>Elige las fotos en el orden en que quieres que se vean.</span>
        <div className={s.meter}><i /></div><b>Subiendo 8 de 12</b>
        <div className={s.grid}>{['casa-alberca', 'sala-amplia', 'cocina-blanca', 'recamara-calida', 'comedor', 'casa-terraza'].map((p, i) => <div key={p}><Pic name={p} />{i === 0 && <small>Portada</small>}</div>)}</div>
      </div></div>
    </Scene>
  )
}

export function PanelScene() {
  const rows = [['101', 'casa-alberca', HOMES[0].title, 'Playa del Carmen · $9,800,000 MXN', 'Publicada', 'ok'], ['102', 'alberca-palmas', HOMES[1].title, 'Zona Hotelera · $7,450,000 MXN', 'Apartada', 'new'], ['104', 'muelle', 'Departamento en preventa junto a la marina', 'Puerto Aventuras', 'Borrador', 'quiet']] as const
  return (
    <Scene label="El panel de propiedades: cada una con su foto, su precio y su estado: publicada, apartada o borrador con el dato que falta.">
      <Panel on="Propiedades">
        <div className={s.top}><strong className={s.h}>Propiedades</strong><em>Agregar propiedad</em></div>
        {rows.map(([ref, pic, title, line, status, tone]) => (
          <div key={ref} className={s.home}><Pic name={pic} /><div><b>{title}</b><span>{ref} · {line}</span><div><em className={s[tone]}>{status}</em>{ref === '101' && <em className={s.hot}>Mercado Libre</em>}{ref === '104' && <span>Falta el precio</span>}</div></div></div>
        ))}
      </Panel>
    </Scene>
  )
}

/** What happens to one photo: the original a photographer delivers, and the three sizes a visitor may be sent. */
export function PhotoScene() {
  return (
    <Scene className={s.sizes} label="Una foto original de 3840 por 2160 pixeles se convierte en tres tamaños: para computadora, tableta y teléfono, sin la ubicación donde se tomó.">
      <figure className={s.orig}><Pic name="casa-alberca" w={1200} /><figcaption><b>Lo que entregas</b>La foto original, grande</figcaption></figure>
      <div className={s.cuts}>
        {[['Computadora', '100%'], ['Tableta', '66%'], ['Teléfono', '40%']].map(([n, w]) => <figure key={n} style={{ width: w }}><Pic name="casa-alberca" /><figcaption>{n}</figcaption></figure>)}
      </div>
    </Scene>
  )
}
