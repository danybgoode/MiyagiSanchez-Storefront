import Link from 'next/link'
import type { Listing } from '@/lib/types'
import { formatPrice } from '@/lib/listings'
import type { PackStep } from '@/lib/mixed-packs'
import { LINE_PRINTS, drawingFor, isUnderwear, type Garment as Kind, type PrintId } from '@/lib/bonetera/prints'
import AskButton from './AskButton'
import City from './City'
import Garment from './Garment'
import Line, { comingSoon, type Hanging } from './Line'
import Sky from './Sky'
import { archivo, chango } from './fonts'
import styles from './bonetera.module.css'

/**
 * Bonetera Nacional's own front page, «El tendedero» (approved by Daniel 2026-12-30): a rooftop clothesline where every
 * garment is a product. Real products hang themselves: the garment and print are read from the title and tags
 * (`drawingFor`), and one without a known print shows its photo. With nothing published yet the line shows the prints as
 * «muy pronto», with no price and nothing to buy.
 */
const SOON_WEAR: Array<[Kind, PrintId]> = [['boxer', 'mantel'], ['brief', 'velador'], ['tee', 'liso'], ['boxer', 'vocho'], ['brief', 'concha'], ['boxer', 'danzon']]

export default function BoneteraFront({ shopName, listings, htmlLang, timeZone, copy, designHref, listingHref, canAsk, packs }: {
  shopName: string
  listings: Listing[]
  htmlLang: string
  timeZone: string
  copy: Record<string, string>
  designHref: string
  listingHref: (id: string) => string
  /** The chat needs its human check configured; without it the button would do nothing, so it is not shown. */
  canAsk: boolean
  /** Real quantity prices, only when there are products to mix. */
  packs: { href: string; steps: PackStep[]; money: (cents: number) => string } | null
}) {
  const t = (key: string) => copy[`bonetera.${key}`]
  const hang = (listing: Listing): Hanging => ({
    key: listing.id,
    name: listing.title,
    note: listing.in_stock === false && !listing.allow_backorder ? t('soldOut') : formatPrice(listing, htmlLang),
    href: listingHref(listing.id),
    drawing: drawingFor(listing),
    photo: listing.images?.[0]?.url ?? null,
  })
  const socks = listings.filter((l) => !isUnderwear(l)).map(hang)
  const wear = listings.filter(isUnderwear).map(hang)
  const open = listings.length > 0
  const design = (id: PrintId) => `${designHref}#dibujo=${id}`

  return (
    <div className={`${styles.shop} ${chango.variable} ${archivo.variable}`} data-bonetera-front="">
      <Sky label={t('sky')} timeZone={timeZone}>
        <div className={styles.intro}>
          <p className={styles.logo}>{shopName.toLowerCase().split(' ').map((word) => <span key={word}>{word}</span>)}</p>
          <h1>{t('title')}</h1>
          <p className={styles.lead}>{open ? t('lead') : t('leadSoon')}</p>
          <Link className={styles.go} href={designHref} prefetch={false}>{t('designCta')}</Link>
        </div>
        <Line label={t('socks')} items={socks.length ? socks : comingSoon(LINE_PRINTS, 'sock', t('soon'), design)} />
        <City className={styles.city} />
      </Sky>

      <section className={styles.wall}>
        <h2>{t('wear')}</h2>
        <Line label={t('wear')} items={wear.length ? wear : SOON_WEAR.map(([garment, id], i) => ({ ...comingSoon([id], garment, t('soon'))[0], key: `${garment}-${id}-${i}` }))} />
        <div className={styles.ledge} aria-hidden="true" />
      </section>

      <section className={styles.yours}>
        <div className={styles.pair} aria-hidden="true"><Garment kind="sock" print="vocho" /><Garment kind="sock" print="concha" /></div>
        <div>
          <h2>{t('designTitle')}</h2>
          <p>{t('designBody')}</p>
          <Link className={styles.go} href={designHref} prefetch={false}>{t('designCta')}</Link>
        </div>
      </section>

      <section className={styles.dozen} id="docena">
        <h2>{t('dozenTitle')}</h2>
        <div>
          <p>{t('dozenBody')}</p>
          {packs && (
            <>
              <ul className={styles.prices}>
                {packs.steps.map((s) => (
                  <li key={s.from}>
                    <span>{s.from === 1 ? copy['packs.one'] : copy['packs.from'].replace('{0}', String(s.from))}</span>
                    <b>{s.exact ? packs.money(s.cents) : copy['packs.low'].replace('{0}', packs.money(s.cents))}</b> {copy['packs.each']}
                  </li>
                ))}
              </ul>
              <Link className={styles.go} href={packs.href} prefetch={false}>{t('dozenBuild')}</Link>{' '}
            </>
          )}
          {canAsk && <AskButton className={styles.go}>{t('dozenCta')}</AskButton>}
        </div>
      </section>
    </div>
  )
}
