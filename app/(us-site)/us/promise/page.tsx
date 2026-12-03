import type { Metadata } from 'next'
import Link from 'next/link'
import { BOOTH_PATH, PROMISE_COPY, PROMISE_PATH } from '@/lib/booth'
import { US_SHARE_IMAGE, shareMetadata } from '@/lib/share-metadata'

/** `/us/promise` — what we do, and never do, with a maker's work (us-board S2.1). Copy and its rules: `lib/booth.ts`. */
export const dynamic = 'force-dynamic'

const URL_ = `https://miyagisanchez.com${PROMISE_PATH}`

export const metadata: Metadata = {
  title: { absolute: PROMISE_COPY.metaTitle },
  description: PROMISE_COPY.metaDescription,
  alternates: { canonical: URL_ },
  ...shareMetadata({ title: PROMISE_COPY.title, description: PROMISE_COPY.metaDescription, url: URL_, fallback: US_SHARE_IMAGE, locale: 'en_US' }),
}

export default function PromisePage() {
  const c = PROMISE_COPY
  return (
    <main lang="en" data-testid="promise-page" style={{ width: '100%', maxWidth: 640, margin: '0 auto', boxSizing: 'border-box', padding: 'var(--s-6) var(--s-4) var(--s-8)', display: 'grid', gap: 'var(--s-5)' }}>
      <h1 className="t-h1" style={{ margin: 0, textWrap: 'balance' }}>{c.title}</h1>
      {c.points.map((point) => (
        <section key={point.title} style={{ display: 'grid', gap: 'var(--s-1)' }}>
          <h2 className="t-h4" style={{ margin: 0 }}>{point.title}</h2>
          <p style={{ margin: 0 }}>{point.body}</p>
        </section>
      ))}
      <p style={{ margin: 0 }}>{c.contact}</p>
      <div><Link href={BOOTH_PATH} className="btn btn-primary">{c.cta}</Link></div>
      <p className="t-small" style={{ margin: 0, color: 'var(--fg-muted)' }}><time dateTime="2026-12-03">{c.updated}</time></p>
    </main>
  )
}
