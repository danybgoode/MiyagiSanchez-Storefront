import Image from 'next/image'
import Link from 'next/link'
import { Courier_Prime, Permanent_Marker } from 'next/font/google'
import CategoryChips from '@/app/components/CategoryChips'
import FavoriteButton from '@/app/components/FavoriteButton'
import FavoritesProvider from '@/app/components/FavoritesProvider'
import HomePersonalizationProvider from '@/app/components/HomePersonalizationProvider'
import HomeRetomaOffers from '@/app/components/HomeRetomaOffers'
import { PendingMark } from '@/app/components/LinkPending'
import { BOOTH_PATH } from '@/lib/booth'
import { isResizableImage } from '@/lib/image-hosts'
import { formatPrice, getBoardPool, getCategoryCounts } from '@/lib/listings'
import { PROCESS_MARKET_ENV, resolvePublishableKeyForMarket } from '@/lib/market-medusa'
import { resolveMarketPresentation } from '@/lib/market-presentation'
import { categoryLabel } from '@/lib/market-vocabulary'
import { getLanguagePreference } from '@/lib/site-language-server'
import type { Listing } from '@/lib/types'
import { BOARD_HOME_COPY, buildBoard, type Shelf } from '@/lib/us-board-home'
import styles from './UsBoardHome.module.css'

const marker = Permanent_Marker({ weight: '400', subsets: ['latin'], display: 'swap' })
const typewriter = Courier_Prime({ weight: ['400', '700'], subsets: ['latin'], display: 'swap' })

/** `/us`: the corkboard, then shelves. The rules are in `lib/us-board-home.ts`; this only draws them. */
export default async function UsBoardHome() {
  const { language, htmlLang } = resolveMarketPresentation('us', await getLanguagePreference())
  const copy = BOARD_HOME_COPY[language]
  const key = resolvePublishableKeyForMarket('us', PROCESS_MARKET_ENV)
  // A server-render snapshot, not client state.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now()
  const [pool, categories] = await Promise.all([getBoardPool('us').catch(() => []), getCategoryCounts('us').catch(() => [])])
  const { front, shelves } = buildBoard(pool, now)
  const shelfTitle = (k: Shelf['key']) => (k.startsWith('category:') ? categoryLabel(k.slice('category:'.length), language) : copy.shelves[k as keyof typeof copy.shelves])
  const href = (l: Listing) => `/us/l/${l.id}`

  return (
    <HomePersonalizationProvider storeUrl={process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'} publishableApiKey={key.status === 'resolved' ? key.token : ''}>
      <FavoritesProvider>
        <div className="max-w-6xl mx-auto px-4 py-4" data-testid="us-board-home">
          <div style={{ display: 'grid', gap: 'var(--s-2)', textAlign: 'center', padding: 'var(--s-3) 0 var(--s-5)' }}>
            <h1 className="t-h1" style={{ margin: 0, textWrap: 'balance' }}>{copy.title}</h1>
            <p style={{ margin: 0, color: 'var(--fg-muted)', textWrap: 'balance' }}>{front.length > 0 ? copy.lead : copy.empty}</p>
          </div>

          <HomeRetomaOffers />

          <section className={`${styles.cork} mb-8`} aria-label={copy.title}>
            <ul className={`${styles.notes} ${front.length < 3 ? styles.few : ''}`}>
              {front.map((l, i) => (
                <li key={l.id} className={styles.note} data-testid="board-note">
                  <Link href={href(l)} className={styles.paper}>
                    <span className={styles.photo}>
                      <Image src={l.images[0].url} alt={l.images[0].alt ?? l.title} fill unoptimized={!isResizableImage(l.images[0].url)} priority={i < 2} sizes="(min-width: 720px) 250px, 50vw" className="object-cover" />
                    </span>
                    <span className={`${styles.by} ${marker.className}`}>{copy.by} {l.shop!.name}</span>
                    <span className={`${styles.title} ${typewriter.className}`}>{l.title}</span>
                    <span className={`${styles.price} ${typewriter.className}`}>{formatPrice(l, htmlLang)}</span>
                    <PendingMark showDot={false} />
                  </Link>
                  <span className={styles.heart}><FavoriteButton listingId={l.id} size="sm" /></span>
                </li>
              ))}
              <li className={styles.note}>
                <Link href={`${BOOTH_PATH}?poster=room`} className={`${styles.paper} ${styles.spot}`} data-testid="board-open-spot">
                  <span className={`${styles.spotTitle} ${marker.className}`}>{copy.spotTitle}</span>
                  <span className={`${styles.spotBody} ${typewriter.className}`}>{copy.spotBody}</span>
                  <span className={`${styles.spotCta} ${typewriter.className}`}>{copy.spotCta}</span>
                </Link>
              </li>
            </ul>
          </section>

          {categories.length > 0 && <CategoryChips className="mb-6" counts={categories} marketBasePath="/us" language={language} />}

          {shelves.map((shelf) => (
            <section key={shelf.key} className="mb-8" data-testid="board-shelf">
              <h2 className="t-h4" style={{ margin: '0 0 var(--s-3)' }}>{shelfTitle(shelf.key)}</h2>
              <ul className={styles.shelf}>
                {shelf.listings.map((l) => (
                  <li key={l.id}>
                    <Link href={href(l)} className="card-tile no-underline block">
                      <span className={styles.photo}>
                        <Image src={l.images[0].url} alt={l.images[0].alt ?? l.title} fill unoptimized={!isResizableImage(l.images[0].url)} sizes="190px" className="object-cover" />
                      </span>
                      <span className="p-2 block">
                        <span className="t-small" style={{ display: 'block', color: 'var(--fg)', fontWeight: 600, overflowWrap: 'anywhere' }}>{copy.by} {l.shop!.name}</span>
                        <span className={styles.title} style={{ color: 'var(--fg-muted)' }}>{l.title}</span>
                        <span className="t-price" style={{ display: 'block', fontSize: 15, marginTop: 4 }}>{formatPrice(l, htmlLang)}</span>
                      </span>
                      <PendingMark showDot={false} />
                    </Link>
                    <span style={{ position: 'absolute', top: 6, right: 6, zIndex: 3 }}><FavoriteButton listingId={l.id} size="sm" /></span>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {front.length > 0 && <p style={{ textAlign: 'center' }}><Link href="/us/l" className="btn btn-secondary">{copy.all}</Link></p>}
        </div>
      </FavoritesProvider>
    </HomePersonalizationProvider>
  )
}
