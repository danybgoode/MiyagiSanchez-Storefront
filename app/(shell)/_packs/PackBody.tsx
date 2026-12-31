import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { archivo, chango } from '@/app/(shell)/_bonetera/fonts'
import boneteraStyles from '@/app/(shell)/_bonetera/bonetera.module.css'
import boneteraPacks from '@/app/(shell)/_bonetera/packs.module.css'
import ShopThemeShell from '@/app/(shell)/_shop-sections/ShopThemeShell'
import { drawnPicture } from '@/lib/bonetera/prints'
import { BONETERA_SHARE_IMAGE, isBonetera } from '@/lib/bonetera/shop'
import { getDictionary } from '@/lib/dictionary'
import { resolveMarketPresentation } from '@/lib/market-presentation'
import { getShopPacks } from '@/lib/mixed-packs-read'
import { shareMetadata } from '@/lib/share-metadata'
import type { ShopPresentationContext } from '@/lib/shop-presentation/context'
import PackBuilder from './PackBuilder'
import styles from './packs.module.css'

export async function packMetadata(ctx: ShopPresentationContext | null): Promise<Metadata> {
  if (!ctx) return { title: 'Página no encontrada' }
  const copy = (await getDictionary(ctx.language)).buyerCopy
  const title = `${copy['packs.title']} · ${ctx.shop.name}`, description = copy['packs.lead']
  const image = isBonetera(ctx.shop.slug) ? BONETERA_SHARE_IMAGE : ctx.shop.logo_url
  return { title, description, ...shareMetadata({ title, description, url: `https://miyagisanchez.com/mx/s/${ctx.shop.slug}/paquetes`, images: image ? [{ url: image }] : [] }) }
}

/** «Arma tu paquete» of one shop. A shop that lets nothing be mixed has no such page. */
export default async function PackBody({ ctx }: { ctx: ShopPresentationContext | null }) {
  if (!ctx) notFound()
  const packs = await getShopPacks(ctx.shop.slug)
  if (!packs?.groups.length) notFound()
  const presentation = resolveMarketPresentation(packs.market === 'us' ? 'us' : 'mx', ctx.language)
  const copy = (await getDictionary(presentation.language)).buyerCopy
  const own = Object.fromEntries(Object.entries(copy).filter(([key]) => key.startsWith('packs.')))
  const bonetera = isBonetera(ctx.shop.slug)
  const drawings = bonetera
    ? Object.fromEntries(packs.groups.flatMap((g) => g.products).flatMap((p) => {
        const drawn = drawnPicture(p)
        return drawn ? [[p.id, drawn]] : []
      }))
    : {}
  const page = (
    <section className={`${styles.page} ${bonetera ? boneteraPacks.packs : ''} ${ctx.basePath ? styles.onPlatform : ''}`}>
      <h1>{copy['packs.title']}</h1>
      <p className={styles.lead}>{copy['packs.lead']}</p>
      <PackBuilder shopSlug={ctx.shop.slug} groups={packs.groups} currency={packs.currency} htmlLang={presentation.htmlLang} copy={own} drawings={drawings} />
    </section>
  )
  if (!bonetera) return <ShopThemeShell theme={ctx.theme} accent={ctx.accent}>{page}</ShopThemeShell>
  return (
    <div className={`${boneteraStyles.shop} ${chango.variable} ${archivo.variable}`} data-bonetera-front="">
      {page}
      <p className={boneteraStyles.back}><Link href={ctx.basePath || '/'} prefetch={false}>{copy['bonetera.back']}</Link></p>
    </div>
  )
}
