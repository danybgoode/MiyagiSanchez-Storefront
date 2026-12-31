import type { Metadata } from 'next'
import PackBody, { packMetadata } from '@/app/(shell)/_packs/PackBody'
import { resolveRequestShopPresentation } from '@/lib/shop-presentation/request-context'

/** «Arma tu paquete», on the shop's own address. The shop comes from middleware's header, never the URL. */
export async function generateMetadata(): Promise<Metadata> {
  return packMetadata(await resolveRequestShopPresentation(null))
}

export default async function ChannelPackPage() {
  return <PackBody ctx={await resolveRequestShopPresentation(null)} />
}
