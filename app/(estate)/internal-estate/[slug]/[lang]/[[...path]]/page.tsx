/**
 * Every page of a real estate agency's site. One route, because the address table (`lib/estate/address.ts`) already says
 * which page each address is, in both languages. Saved after the first visit and redrawn when she changes something.
 *
 * 🚨 Nothing here may read the request (cookies, headers, search): that would make every visit wait for a fresh render.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AMENITIES, FURNISHED, KINDS, OWNERSHIP, type Lang } from '@/lib/estate/catalog'
import { estateHref, placeFor, type Place } from '@/lib/estate/address'
import { PHOTO_CREDITS, SITE_COPY, type SiteCopy } from '@/lib/estate/copy'
import { factsLine, meters, money, pesos, tourId, videoId, type Photo, type PublicProperty } from '@/lib/estate/property'
import { phoneDigits, whatsappUrl } from '@/lib/estate/site'
import { blocks } from '@/lib/estate/article'
import { getPublicEstate, type PublicEstate } from '@/lib/estate/store'
import { onCoast } from '@/lib/estate/coast'
import { AreaList, Card, Coast, Picture, Tags, photoSrc, placeName, toCard } from '@/app/components/estate/parts'
import PropertyBrowser from '@/app/components/estate/PropertyBrowser'
import LeadForm from '@/app/components/estate/LeadForm'
import Gallery from '@/app/components/estate/Gallery'
import Measure from '@/app/components/estate/Measure'

export const revalidate = 3600
export const dynamicParams = true
export const generateStaticParams = () => []

type Params = { slug: string; lang: string; path?: string[] }
type View = { site: PublicEstate; lang: Lang; t: SiteCopy; place: Place; property?: PublicProperty; article?: PublicEstate['articles']['es'][number]; wa: string | null }

async function resolve(params: Params): Promise<View | null> {
  if (params.lang !== 'es' && params.lang !== 'en') return null
  const lang: Lang = params.lang, place = placeFor(lang, params.path ?? [])
  if (!place) return null
  const site = await getPublicEstate(params.slug)
  if (!site) return null
  const t = SITE_COPY[lang]
  const property = place.page === 'properties' && place.slug ? site.properties[lang].find((p) => p.slug === place.slug) : undefined
  const article = place.page === 'articles' && place.slug ? site.articles[lang].find((a) => a.slug === place.slug) : undefined
  if (place.slug && !property && !article) return null
  const wa = whatsappUrl(site.settings, property ? t.waProperty(property.title, `${site.origin}${estateHref(lang, 'properties', property.slug)}`) : t.waGeneral(site.settings.name))
  return { site, lang, t, place, property, article, wa }
}

const regionOf = (site: PublicEstate, lang: Lang) => site.settings.region[lang] || site.settings.region.es || site.settings.areas[0]?.city || 'México'

/** The same page in the other language; an article nobody translated leads to the list instead of to a 404. */
function otherHref({ site, lang, place }: Pick<View, 'site' | 'lang' | 'place'>): { href: string; exact: boolean } {
  const other: Lang = lang === 'es' ? 'en' : 'es'
  const exact = place.page !== 'articles' || !place.slug || site.articles[other].some((a) => a.slug === place.slug)
  return { href: estateHref(other, place.page, exact ? place.slug : undefined), exact }
}

function describe(v: View): { title: string; description: string } {
  const { t, place, property, article, site, lang } = v, name = site.settings.name
  if (property) return { title: property.title, description: `${KINDS[property.kind].one[lang]} · ${placeName(property)}. ${[factsLine(property, lang), money(property).mxn].filter(Boolean).join('. ')}.` }
  if (article) return { title: article.title, description: article.summary || article.body.slice(0, 150) }
  switch (place.page) {
    case 'home': return { title: `${name}: ${t.home.title(regionOf(site, lang))}`, description: t.home.lead }
    case 'properties': return { title: t.list.title, description: `${t.home.title(regionOf(site, lang))}. ${t.list.intro}` }
    case 'about': return { title: t.about.title, description: (site.settings.about[lang] || t.about.fallback(name, regionOf(site, lang))).split('\n')[0].slice(0, 160) }
    case 'buying': return { title: t.buying.title, description: t.buying.lead }
    case 'articles': return { title: t.articles.title, description: t.articles.lead }
    case 'contact': return { title: t.contact.title, description: t.contact.lead }
    case 'privacy': return { title: t.privacy.title, description: t.privacy.title }
    case 'thanks': return { title: t.thanks.title, description: t.thanks.lead }
  }
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const v = await resolve(await params)
  if (!v) return { robots: { index: false } }
  const { site, lang, place, property } = v, { title, description } = describe(v), other = otherHref(v)
  const here = estateHref(lang, place.page, place.slug), esHref = lang === 'es' ? here : other.href, enHref = lang === 'en' ? here : other.href
  const photo = property?.photos[0]?.url
  const any = photo ?? (site.settings.map ? undefined : site.properties[lang].find((p) => p.photos.length)?.photos[0].url)
  const image = any ? (any.startsWith('/') ? photoSrc(any, 1200) : any) : site.settings.map ? '/estate/compartir.jpg' : null
  const hidden = site.paused || !site.settings.indexable || property?.is_example || place.page === 'thanks'
  return {
    metadataBase: new URL(site.origin),
    title: place.page === 'home' ? title : `${title} | ${site.settings.name}`, description,
    alternates: { canonical: here, ...(other.exact ? { languages: { 'es-MX': esHref, en: enHref, 'x-default': esHref } } : {}) },
    openGraph: { type: v.article ? 'article' : 'website', siteName: site.settings.name, locale: lang === 'en' ? 'en_US' : 'es_MX', title, description, url: here, ...(image ? { images: [{ url: image, alt: title }] } : {}) },
    twitter: { card: 'summary_large_image', title, description, ...(image ? { images: [image] } : {}) },
    robots: hidden ? { index: false, follow: true } : { index: true, follow: true, 'max-image-preview': 'large' },
    verification: {
      ...(site.settings.google_verification ? { google: site.settings.google_verification } : {}),
      ...(site.settings.meta_verification ? { other: { 'facebook-domain-verification': site.settings.meta_verification } } : {}),
    },
    formatDetection: { telephone: false }, icons: { icon: '/estate/icono.svg' },
  }
}

const Json = ({ data }: { data: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
const Text = ({ body }: { body: string }) => <>{body.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</>
const External = ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={href} className={className} target="_blank" rel="noopener noreferrer">{children}</a>

function Header({ site, lang, t, place, wa, home }: View & { home?: boolean }) {
  const other = otherHref({ site, lang, place })
  const links = (['properties', 'buying', 'articles', 'about', 'contact'] as const).filter((p) => p !== 'articles' || site.articles[lang].length > 0)
  const nav = links.map((p) => <a key={p} href={estateHref(lang, p)} aria-current={place.page === p ? 'page' : undefined}>{t.nav[p]}</a>)
  const language = <a className="es-lang" href={other.href} hrefLang={lang === 'es' ? 'en' : 'es-MX'} lang={lang === 'es' ? 'en' : 'es-MX'}>{t.other}</a>
  return (
    <header className={`es-head${home ? ' es-head--home' : ''}`}>
      <a className="es-skip" href="#contenido">{t.skip}</a>
      <a className="es-name" href={estateHref(lang, 'home')}>{site.settings.name}</a>
      <nav className="es-nav" aria-label={t.menu}>{nav}</nav>
      <div className="es-head__side">
        {language}
        {wa ? <External className="es-btn es-btn--small" href={wa}>{t.whatsapp}</External> : <a className="es-btn es-btn--small" href={estateHref(lang, 'contact')}>{t.write}</a>}
      </div>
      <details className="es-menu"><summary>{t.menu}</summary><nav aria-label={t.menu}>{nav}{language}</nav></details>
    </header>
  )
}

function Footer({ site, lang, t }: View) {
  const s = site.settings
  return (
    <footer className="es-foot">
      <div className="es-foot__top">
        <p className="es-foot__name">{s.name}</p>
        <ul>
          {s.phone && <li><a href={`tel:+${phoneDigits(s.phone)}`}>{s.phone}</a></li>}
          {s.email && <li><a href={`mailto:${s.email}`}>{s.email}</a></li>}
          {s.address && <li>{s.address}</li>}
          {s.license && <li>{t.foot.license}: {s.license}</li>}
        </ul>
        <ul>
          <li><a href={estateHref(lang, 'properties')}>{t.nav.properties}</a></li><li><a href={estateHref(lang, 'buying')}>{t.nav.buying}</a></li>
          <li><a href={estateHref(lang, 'contact')}>{t.nav.contact}</a></li><li><a href={estateHref(lang, 'privacy')}>{t.foot.privacy}</a></li>
          {s.instagram && <li><External href={`https://www.instagram.com/${s.instagram}/`}>Instagram</External></li>}
          {s.facebook && <li><External href={`https://www.facebook.com/${s.facebook}`}>Facebook</External></li>}
        </ul>
      </div>
      <p className="es-foot__fine">
        {t.foot.legal} {s.map && <><External href="https://www.openstreetmap.org/copyright">{t.foot.osm}</External>. {t.foot.photos} {PHOTO_CREDITS.map((c, i) => <span key={c.by}>{i > 0 && ', '}{c.by} (<External href={c.href}>{c.license}</External>)</span>)}. </>}{t.foot.made} <External href="https://miyagisanchez.com">Miyagi Sánchez</External>.
      </p>
    </footer>
  )
}

function areaCounts(list: PublicProperty[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of list) if (p.status !== 'sold') out[p.zone] = (out[p.zone] ?? 0) + 1
  return out
}

function Home(v: View) {
  const { site, lang, t } = v, map = site.settings.map, list = site.properties[lang], lead = list.find((p) => p.status === 'published' && p.photos.length) ?? null
  const rest = list.filter((p) => p !== lead && p.status !== 'sold').slice(0, 6)
  const side: Photo | null = map ? { url: '/estate/fotos/costa', kind: 'photo' } : lead?.photos[1] ?? rest.find((p) => p.photos.length)?.photos[0] ?? null
  return (
    <>
      <section className="es-open">
        <div className="es-open__words">
          <h1>{t.home.title(regionOf(site, lang))}</h1>
          <p>{t.home.lead}</p>
          <p className="es-actions"><a className="es-btn" href={estateHref(lang, 'properties')}>{t.home.see}</a><a className="es-btn es-btn--line" href={estateHref(lang, 'contact')}>{t.home.ask}</a></p>
        </div>
        {lead && (
          <a className="es-lead" href={estateHref(lang, 'properties', lead.slug)}>
            <Picture photo={lead.photos[0]} alt={`${t.card.photo} ${lead.title}`} sizes="(max-width: 900px) 100vw, 60vw" eager />
            <Tags p={lead} t={t} />
            <span className="es-lead__words"><strong>{lead.title}</strong><span>{placeName(lead)}</span><span>{money(lead).mxn}</span></span>
          </a>
        )}
        <div className="es-open__coast"><h2>{t.home.areas}</h2>{site.settings.map ? <Coast lang={lang} areas={site.settings.areas} counts={areaCounts(list)} label={t.home.areas} /> : <AreaList lang={lang} areas={site.settings.areas} counts={areaCounts(list)} label={t.home.areas} />}</div>
      </section>
      {rest.length > 0 && (
        <section className="es-band">
          <div className="es-band__head"><h2>{t.home.latest}</h2><a className="es-more" href={estateHref(lang, 'properties')}>{t.home.all}</a></div>
          <div className="es-grid">{rest.map((p) => <Card key={p.id} p={toCard(p)} lang={lang} t={t} />)}</div>
        </section>
      )}
      <section className={`es-how${side ? '' : ' es-how--plain'}`}>
        {side && <Picture className="es-how__photo" photo={side} alt="" sizes="(max-width: 800px) 100vw, 50vw" />}
        <div className="es-how__words">
          <h2>{t.home.how}</h2>
          <ol>{t.home.steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol>
          <a className="es-more" href={estateHref(lang, 'buying')}>{t.home.howMore}</a>
        </div>
      </section>
      <Ask v={v} title={t.home.ask} lead={t.contact.lead} />
    </>
  )
}

function Ask({ v, title, lead }: { v: View; title: string; lead?: string }) {
  const { site, lang, t, wa } = v, s = site.settings
  return (
    <section className="es-ask" id="informes">
      <div className="es-ask__words">
        <h2>{title}</h2>{lead && <p>{lead}</p>}
        <ul className="es-ways">
          {wa && <li><External href={wa}>{t.whatsapp}</External></li>}
          {s.phone && <li><a href={`tel:+${phoneDigits(s.phone)}`}>{s.phone}</a></li>}
          {s.email && <li><a href={`mailto:${s.email}`}>{s.email}</a></li>}
        </ul>
      </div>
      <LeadForm site={site.slug} lang={lang} property={v.property && { id: v.property.id, title: v.property.title }} />
    </section>
  )
}

function Property(v: View & { property: PublicProperty }) {
  const { site, lang, t, property: p, wa } = v, price = money(p), rows = t.prop.rows, note = p.is_example ? t.prop.exampleNote : p.status === 'sold' ? t.prop.soldNote : p.status === 'reserved' ? t.prop.reservedNote : null
  const month = p.delivery_date ? new Date(`${p.delivery_date}-15T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-US' : 'es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null
  const facts: Array<[string, string | number | null]> = [
    [rows.built, p.built_m2 && meters(p.built_m2)], [rows.land, p.land_m2 && meters(p.land_m2)], [rows.beds, KINDS[p.kind].rooms ? p.bedrooms : null], [rows.baths, p.bathrooms], [rows.half, p.half_bathrooms],
    [rows.parking, p.parking], [rows.floor, p.floor], [rows.year, p.year], [rows.fee, p.maintenance_mxn ? `${pesos(p.maintenance_mxn)} MXN` : null],
    [rows.furnished, p.furnished && FURNISHED[p.furnished][lang]], [rows.delivery, p.delivery === 'ready' ? t.prop.ready : p.delivery === 'presale' ? (month ? `${t.prop.on} ${month}` : t.prop.presale) : null],
    [rows.ownership, p.ownership && OWNERSHIP[p.ownership][lang]], [rows.kind, KINDS[p.kind].one[lang]], [rows.ref, p.ref],
  ]
  const others = site.properties[lang].filter((o) => o.id !== p.id && o.status !== 'sold')
  const similar = [...others.filter((o) => o.zone === p.zone), ...others.filter((o) => o.zone !== p.zone && o.kind === p.kind), ...others.filter((o) => o.zone !== p.zone && o.kind !== p.kind)].slice(0, 3)
  const video = videoId(p.video_url), tour = tourId(p.tour_url), here = p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : null
  const url = `${site.origin}${estateHref(lang, 'properties', p.slug)}`
  return (
    <article className="es-prop">
      <p className="es-back"><a href={estateHref(lang, 'properties')}>{t.prop.back}</a></p>
      {p.photos.length > 0 && (
        <Gallery photos={p.photos} words={{ all: t.prop.photos(p.photos.length), close: t.close, next: t.prop.next, prev: t.prop.prev, alt: p.title }}>
          {p.photos.slice(0, 5).map((photo, i) => <span key={photo.url} data-photo={i}><Picture photo={photo} alt={i === 0 ? `${t.card.photo} ${p.title}` : ''} sizes={i === 0 ? '(max-width: 800px) 100vw, 66vw' : '(max-width: 800px) 50vw, 33vw'} eager={i === 0} /></span>)}
        </Gallery>
      )}
      <div className="es-prop__top">
        <div>
          <p className="es-prop__place">{placeName(p)} <Tags p={p} t={t} /></p>
          <h1>{p.title}</h1>
          <p className="es-prop__line">{factsLine(p, lang)}</p>
        </div>
        <div className="es-price">
          <p className="es-price__main">{price.mxn}</p>{price.usd && <p className="es-price__usd">{price.usd}</p>}
          {p.status !== 'sold' && <p className="es-actions"><a className="es-btn" href="#informes">{t.prop.ask}</a></p>}
        </div>
      </div>
      {note && <p className="es-note">{note}</p>}
      <div className="es-prop__body">
        <div className="es-prop__text">
          <h2>{t.prop.about}</h2><Text body={p.description} />
          {p.amenities.length > 0 && <><h2>{t.prop.amenities}</h2><ul className="es-has">{p.amenities.map((a) => <li key={a}>{AMENITIES[a][lang]}</li>)}</ul></>}
        </div>
        <div className="es-prop__facts">
          <h2>{t.prop.facts}</h2>
          <dl>{facts.filter(([, value]) => value != null && value !== '' && value !== 0).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <p className="es-small">{t.prop.priceNote}{price.usd && ` ${t.prop.usdNote}`}</p>
        </div>
      </div>
      {p.plans.length > 0 && <section className="es-plans"><h2>{t.prop.plans}</h2><div>{p.plans.map((plan) => <External key={plan.url} href={photoSrc(plan.url, 1920)}><Picture photo={plan} alt={t.prop.plans} sizes="(max-width: 800px) 100vw, 50vw" /></External>)}</div></section>}
      {(video || tour) && (
        <p className="es-actions es-media">
          {video && <External className="es-btn es-btn--line" href={`https://www.youtube.com/watch?v=${video}`}>{t.prop.video}</External>}
          {tour && <External className="es-btn es-btn--line" href={`https://my.matterport.com/show/?m=${tour}`}>{t.prop.tour}</External>}
        </p>
      )}
      {here && (
        <section className="es-where">
          <div><h2>{t.prop.where}</h2><p>{placeName(p)}</p>{!p.show_exact && <p className="es-small">{t.prop.approx}</p>}
            {!p.is_example && <p><External className="es-more" href={`https://www.google.com/maps/search/?api=1&query=${here.lat},${here.lng}`}>{t.prop.map}</External></p>}</div>
          {site.settings.map && onCoast(here.lat, here.lng) && <Coast lang={lang} areas={site.settings.areas} here={here} label={`${t.prop.where}: ${placeName(p)}`} />}
        </section>
      )}
      <Ask v={v} title={t.prop.ask} />
      {similar.length > 0 && <section className="es-band"><div className="es-band__head"><h2>{t.prop.similar}</h2></div><div className="es-grid">{similar.map((o) => <Card key={o.id} p={toCard(o)} lang={lang} t={t} />)}</div></section>}
      <div className="es-bar">{wa && <External className="es-btn es-btn--line" href={wa}>{t.whatsapp}</External>}<a className="es-btn" href="#informes">{t.form.title}</a></div>
      <Json data={{
        '@context': 'https://schema.org', '@type': 'RealEstateListing', name: p.title, description: p.description, url, inLanguage: lang === 'en' ? 'en' : 'es-MX', image: p.photos.map((x) => new URL(photoSrc(x.url, 1200), site.origin).href),
        offers: { '@type': 'Offer', price: p.price_mxn, priceCurrency: 'MXN', availability: `https://schema.org/${p.status === 'sold' ? 'SoldOut' : p.status === 'reserved' ? 'LimitedAvailability' : 'InStock'}`, seller: { '@type': 'RealEstateAgent', name: site.settings.name } },
        about: { '@type': KINDS[p.kind].rooms ? (KINDS[p.kind].land ? 'House' : 'Apartment') : 'Place', ...(KINDS[p.kind].rooms && p.bedrooms ? { numberOfBedrooms: p.bedrooms } : {}), ...(p.built_m2 ? { floorSize: { '@type': 'QuantitativeValue', value: p.built_m2, unitCode: 'MTK' } } : {}), address: { '@type': 'PostalAddress', addressLocality: p.area.city, addressRegion: p.area.state, addressCountry: 'MX' } },
      }} />
    </article>
  )
}

function Plain({ title, lead, children }: { title: string; lead?: string; children: React.ReactNode }) {
  return <article className="es-plain"><header><h1>{title}</h1>{lead && <p>{lead}</p>}</header>{children}</article>
}

function Body(v: View) {
  const { site, lang, t, place, property, article, wa } = v, s = site.settings
  if (property) return <Property {...v} property={property} />
  if (article) return (
    <Plain title={article.title} lead={article.summary}>
      <div className="es-text">{blocks(article.body).map((b, i) => (b.kind === 'h' ? <h2 key={i}>{b.text}</h2> : b.kind === 'ul' ? <ul key={i}>{b.items.map((x) => <li key={x}>{x}</li>)}</ul> : <p key={i}>{b.text}</p>))}</div>
      <p><a className="es-more" href={estateHref(lang, 'articles')}>{t.articles.back}</a></p>
      <Json data={{ '@context': 'https://schema.org', '@type': 'Article', headline: article.title, description: article.summary, datePublished: article.published_at, inLanguage: lang === 'en' ? 'en' : 'es-MX', author: { '@type': 'Organization', name: s.name } }} />
    </Plain>
  )
  switch (place.page) {
    case 'home': return <Home {...v} />
    case 'properties': return (
      <section className="es-list">
        <header><h1>{t.list.title}</h1><p>{t.list.intro}</p></header>
        {site.properties[lang].length ? <PropertyBrowser items={site.properties[lang].map(toCard)} areas={site.settings.areas.map(({ key, name }) => ({ key, name }))} lang={lang} /> : <div className="es-empty"><p>{t.list.empty}</p><a className="es-btn" href={estateHref(lang, 'contact')}>{t.home.ask}</a></div>}
      </section>
    )
    case 'about': return (
      <>
        <Plain title={s.name}><div className="es-text"><Text body={s.about[lang] || s.about.es || t.about.fallback(s.name, regionOf(site, lang))} />{s.agent && <p><strong>{s.agent}</strong></p>}{s.license && <p>{t.about.license}: {s.license}</p>}</div></Plain>
 {s.map && <Picture className="es-wide" photo={{ url: '/estate/fotos/marina', kind: 'photo' }} alt="" sizes="100vw" />}
        <Ask v={v} title={t.about.ctaTitle} lead={t.contact.lead} />
      </>
    )
    case 'buying': return (
      <>
        <Plain title={t.buying.title} lead={t.buying.lead}><div className="es-text">{t.buying.sections.map(([h, ps]) => <section key={h}><h2>{h}</h2>{ps.map((x) => <p key={x}>{x}</p>)}</section>)}<p className="es-small">{t.buying.note}</p></div></Plain>
        <Ask v={v} title={t.buying.cta} />
      </>
    )
    case 'articles': return (
      <Plain title={t.articles.title} lead={t.articles.lead}>
        {site.articles[lang].length === 0 ? <p>{t.articles.empty}</p> : <ul className="es-articles">{site.articles[lang].map((a) => <li key={a.slug}><h2><a href={estateHref(lang, 'articles', a.slug)}>{a.title}</a></h2><p>{a.summary}</p></li>)}</ul>}
      </Plain>
    )
    case 'contact': return (
      <>
        <Ask v={v} title={t.contact.title} lead={t.contact.lead} />
        {(s.hours[lang] || s.hours.es || s.address) && <dl className="es-office">{(s.hours[lang] || s.hours.es) && <div><dt>{t.contact.hours}</dt><dd>{s.hours[lang] || s.hours.es}</dd></div>}{s.address && <div><dt>{t.contact.address}</dt><dd>{s.address}</dd></div>}</dl>}
      </>
    )
    case 'privacy': return <Plain title={t.privacy.title}><div className="es-text">{t.privacy.sections(s.name, s.email || s.phone).map(([h, x]) => <section key={h}><h2>{h}</h2><p>{x}</p></section>)}<p className="es-small">{t.privacy.updated}</p></div></Plain>
    case 'thanks': return <Plain title={t.thanks.title} lead={t.thanks.lead}><p className="es-actions"><a className="es-btn" href={estateHref(lang, 'properties')}>{t.thanks.more}</a>{wa && <External className="es-btn es-btn--line" href={wa}>{t.thanks.faster}</External>}</p></Plain>
  }
}

export default async function EstatePage({ params }: { params: Promise<Params> }) {
  const v = await resolve(await params)
  if (!v) notFound()
  if (v.site.paused) return <main className="es-missing"><h1>{v.t.paused.title}</h1><p>{v.t.paused.lead}</p></main>
  const s = v.site.settings, home = v.place.page === 'home'
  return (
    <>
      <Header {...v} home={home} />
      <main id="contenido"><Body {...v} /></main>
      <Footer {...v} />
      <Measure ids={{ ga4: s.ga4_id, ads: s.google_ads_id, adsLabel: s.google_ads_label, pixel: s.meta_pixel_id }} page={v.place.page} property={v.property && !v.property.is_example ? String(v.property.ref) : undefined} />
      {home && <Json data={{ '@context': 'https://schema.org', '@type': 'RealEstateAgent', name: s.name, url: v.site.origin, areaServed: regionOf(v.site, v.lang), ...(s.phone ? { telephone: `+${phoneDigits(s.phone)}` } : {}), ...(s.email ? { email: s.email } : {}), ...(s.address ? { address: s.address } : {}) }} />}
    </>
  )
}
