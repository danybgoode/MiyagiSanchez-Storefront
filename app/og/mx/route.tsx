import MexicoMarketplaceOgImage from '@/app/opengraph-image'

/** A STABLE address for the Mexico marketplace card (us-board S1.4) — see app/og/us/route.tsx for why. */
export function GET() {
  return MexicoMarketplaceOgImage()
}
