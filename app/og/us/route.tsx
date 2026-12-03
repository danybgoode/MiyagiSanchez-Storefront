import UnitedStatesMarketplaceOgImage from '@/app/(us-site)/us/opengraph-image'

/**
 * A STABLE address for the US share card (us-board S1.4). Next names a segment's `opengraph-image` with a build hash,
 * so metadata elsewhere cannot point at it; US shop pages with no banner or logo used the Spanish Puesto card instead.
 */
export function GET() {
  return UnitedStatesMarketplaceOgImage()
}
