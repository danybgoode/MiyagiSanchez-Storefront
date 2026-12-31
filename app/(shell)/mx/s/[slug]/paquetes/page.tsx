import type { Metadata } from 'next'
import PackBody, { packMetadata } from '@/app/(shell)/_packs/PackBody'
import { resolveMarketShopPresentation } from '@/lib/shop-presentation/request-context'

type Props = { params: Promise<{ slug: string }> }

/** «Arma tu paquete», on the marketplace. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return packMetadata(await resolveMarketShopPresentation((await params).slug, { marketBasePath: '/mx', market: 'mx' }))
}

export default async function MarketPackPage({ params }: Props) {
  return <PackBody ctx={await resolveMarketShopPresentation((await params).slug, { marketBasePath: '/mx', market: 'mx' })} />
}
