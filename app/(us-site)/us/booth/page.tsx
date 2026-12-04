import type { Metadata } from 'next'
import Link from 'next/link'
import DescribeBox from '@/app/(shell)/mx/vende/_components/DescribeBox'
import { BOOTH_COPY, BOOTH_PATH, PROMISE_PATH, posterFor } from '@/lib/booth'
import { LANDING_EXAMPLES } from '@/lib/prompt-to-shop/landing-examples'
import { usSellerCtaHref } from '@/lib/seller-acquisition'
import { US_SHARE_IMAGE, shareMetadata } from '@/lib/share-metadata'
import BoardFlyer from './BoardFlyer'

/**
 * `/us/booth` — where every US board post, flyer and link lands (us-board S2.3, decision 10: the flyer version).
 *
 * The poster that was tapped (`?poster=`), then the shop builder's own box: a sentence, a photo, a list or a shop link
 * makes a US shop, which is a free Booth by its market (`isUsShop`). Nothing to apply for and nobody to wait for.
 *
 * Per request: the box needs `TURNSTILE_SITE_KEY` at RUNTIME, the poster comes from `searchParams`, and the chrome
 * follows the visitor's stored language.
 */
export const dynamic = 'force-dynamic'

const URL_ = `https://miyagisanchez.com${BOOTH_PATH}`

export const metadata: Metadata = {
  title: { absolute: BOOTH_COPY.metaTitle },
  description: BOOTH_COPY.metaDescription,
  // No hreflang twin: `/us/vende` is already paired with the longer `/us/sell`, and a pair must name each other.
  alternates: { canonical: URL_ },
  ...shareMetadata({ title: BOOTH_COPY.title, description: BOOTH_COPY.metaDescription, url: URL_, fallback: US_SHARE_IMAGE, locale: 'en_US' }),
}

export default async function BoothPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams
  const { id, poster } = posterFor(query.poster)
  const c = BOOTH_COPY
  return (
    <main lang="en" data-testid="booth-page" data-poster={id} style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: 'var(--s-5) var(--s-4) var(--s-8)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--s-5)' }}>
      <BoardFlyer poster={poster} />
      <div style={{ display: 'grid', gap: 'var(--s-2)', textAlign: 'center' }}>
        <p className="t-small" style={{ margin: 0, color: 'var(--fg-muted)' }}>{c.eyebrow}</p>
        <h1 className="t-h1" style={{ margin: 0, textWrap: 'balance' }}>{c.title}</h1>
        <p style={{ margin: 0, textWrap: 'balance' }}>{c.lead}</p>
      </div>
      <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
        <p className="t-small" style={{ margin: 0, color: 'var(--fg-muted)' }}>{c.start}</p>
        <DescribeBox siteKey={process.env.TURNSTILE_SITE_KEY || null} manualHref={usSellerCtaHref(query)} locale="en" marketHint="us" examples={LANDING_EXAMPLES['us-booth']} />
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--s-2)' }}>
        {c.ticks.map((tick) => (
          <li key={tick} className="flex gap-2 items-start"><i className="iconoir-check" aria-hidden="true" style={{ color: 'var(--success)' }} />{tick}</li>
        ))}
      </ul>
      <section className="card-panel" style={{ padding: 'var(--s-4)', display: 'grid', gap: 'var(--s-2)' }}>
        <h2 className="t-h4" style={{ margin: 0 }}>{c.feesTitle}</h2>
        <p style={{ margin: 0 }}>{c.fees}</p>
        <p className="t-small" style={{ margin: 0, color: 'var(--fg-muted)' }}>{c.feesNote}</p>
      </section>
      <section style={{ display: 'grid', gap: 'var(--s-2)' }}>
        <h2 className="t-h4" style={{ margin: 0 }}>{c.promiseTitle}</h2>
        <p style={{ margin: 0 }}>{c.promise} <Link href={PROMISE_PATH}>{c.promiseLink}</Link></p>
      </section>
      <section style={{ display: 'grid', gap: 'var(--s-2)' }}>
        <h2 className="t-h4" style={{ margin: 0 }}>{c.ruleTitle}</h2>
        <p style={{ margin: 0 }}>{c.rule}</p>
      </section>
      <p className="t-small" style={{ margin: 0, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 'var(--s-2) var(--s-4)' }}>
        <Link href="/shop/manage" prefetch={false}>{c.haveOne}</Link>
        <Link href="/us/vende" hrefLang="es-US" lang="es" prefetch={false}>{c.spanish}</Link>
      </p>
    </main>
  )
}
