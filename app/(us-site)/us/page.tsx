import type { Metadata } from 'next'
import UsBoardHome from '@/components/us-board/UsBoardHome'
import { marketLandingMetadata } from '@/lib/market-seo'

// 2026-11-13: per request, not ISR. The chrome follows the visitor's stored ES/EN choice (`lib/site-language.ts`),
// and a cookie-dependent render must never be cached for the next visitor. Data stays cached at the fetch layer.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: { absolute: 'Miyagi Sánchez United States — Marketplace' },
  description: 'A board of things made, designed or found by a person. Meet the maker, then buy from them directly.',
  robots: { index: true, follow: true },
  ...marketLandingMetadata('us'),
}

/** The US home is the board (us-board S4.1). Mexico keeps its own home. */
export default function UnitedStatesMarketplacePage() {
  return <UsBoardHome />
}
