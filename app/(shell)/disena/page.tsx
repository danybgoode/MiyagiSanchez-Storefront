import type { Metadata } from 'next'
import DesignBody, { designMetadata } from '@/app/(shell)/_bonetera/DesignBody'
import { resolveRequestShopPresentation } from '@/lib/shop-presentation/request-context'

/** Bonetera Nacional's «design your own», on the shop's own address. The shop comes from middleware's header, never the URL. */
export async function generateMetadata(): Promise<Metadata> {
  return designMetadata(await resolveRequestShopPresentation(null))
}

export default async function ChannelDesignPage() {
  return <DesignBody ctx={await resolveRequestShopPresentation(null)} />
}
