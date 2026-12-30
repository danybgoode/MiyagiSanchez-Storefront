import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getDictionary } from '@/lib/dictionary'
import { BONETERA_SHARE_IMAGE, isBonetera } from '@/lib/bonetera/shop'
import { shareMetadata } from '@/lib/share-metadata'
import type { ShopPresentationContext } from '@/lib/shop-presentation/context'
import Fabric from './Fabric'
import SockDesigner from './SockDesigner'
import { archivo, chango } from './fonts'
import styles from './bonetera.module.css'

/** «Tejido»: design your own sock. Only Bonetera Nacional has this page; for every other shop it does not exist. */
export async function designMetadata(ctx: ShopPresentationContext | null): Promise<Metadata> {
  if (!ctx || !isBonetera(ctx.shop.slug)) return { title: 'Página no encontrada' }
  const copy = (await getDictionary(ctx.language)).buyerCopy
  const title = `${copy['bonetera.shareTitle']} · ${ctx.shop.name}`, description = copy['bonetera.designBody']
  return { title, description, ...shareMetadata({ title, description, url: 'https://miyagisanchez.com/mx/s/bonetera-nacional/disena', images: [{ url: BONETERA_SHARE_IMAGE }] }) }
}

export default async function DesignBody({ ctx }: { ctx: ShopPresentationContext | null }) {
  if (!ctx || !isBonetera(ctx.shop.slug)) notFound()
  const copy = (await getDictionary(ctx.language)).buyerCopy
  const own = Object.fromEntries(Object.entries(copy).filter(([key]) => key.startsWith('bonetera.')))
  return (
    <div className={`${styles.shop} ${chango.variable} ${archivo.variable}`} data-bonetera-front="">
      <Fabric again={copy['bonetera.knitAgain']} />
      <SockDesigner copy={own} yarnNames={copy['bonetera.yarnNames'].split(', ')} />
      <p className={styles.back}><Link href={ctx.basePath || '/'} prefetch={false}>{copy['bonetera.back']}</Link></p>
    </div>
  )
}
