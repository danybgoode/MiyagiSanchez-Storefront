import type { Metadata } from 'next'
import DesignBody, { designMetadata } from '@/app/(shell)/_bonetera/DesignBody'
import { resolveMarketShopPresentation } from '@/lib/shop-presentation/request-context'

type Props = { params: Promise<{ slug: string }> }

/** Bonetera Nacional's «design your own», on the marketplace. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return designMetadata(await resolveMarketShopPresentation((await params).slug, { marketBasePath: '/mx', market: 'mx' }))
}

export default async function MarketDesignPage({ params }: Props) {
  return <DesignBody ctx={await resolveMarketShopPresentation((await params).slug, { marketBasePath: '/mx', market: 'mx' })} />
}
