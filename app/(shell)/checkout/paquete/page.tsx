import { headers } from 'next/headers'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { currentUser } from '@clerk/nextjs/server'
import { BuyerPresentationProvider } from '@/app/components/BuyerPresentationContext'
import type { CartItem } from '@/app/components/CartContext'
import { drawnPicture } from '@/lib/bonetera/prints'
import { isBonetera } from '@/lib/bonetera/shop'
import { isShopClaimed } from '@/lib/claim'
import { getDictionary } from '@/lib/dictionary'
import { getShop } from '@/lib/listings'
import { formatPresentationCurrency, resolveMarketPresentation } from '@/lib/market-presentation'
import { linesTotal, packOrder, readPicks, sizeLabel, writePicks } from '@/lib/mixed-packs'
import { getShopPacksNow } from '@/lib/mixed-packs-read'
import { thumbSrc } from '@/lib/photo'
import { getLanguagePreference } from '@/lib/site-language-server'
import CheckoutExperience from '../CheckoutExperience'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined)

/**
 * Checkout of a mixed pack: `?tienda=<shop>&piezas=<variant>:<pieces>,…`. The whole order is in the link, so it works
 * from a shop's own address (another site, with its own storage), from a shared link and from a buyer's agent. The
 * link never carries a price: it is read here to show it, and worked out again by the backend to charge it.
 */
export default async function PackCheckoutPage({ searchParams }: Props) {
  const params = await searchParams
  const slug = one(params.tienda), picks = readPicks(one(params.piezas)), origin = one(params.origin)
  if (!slug || !/^[a-z0-9-]{1,80}$/.test(slug)) notFound()
  const onOwnAddress = !!(await headers()).get('x-miyagi-shop-slug')
  const builder = `${onOwnAddress ? '' : `/mx/s/${slug}`}/paquetes`

  const [shop, packs, user] = await Promise.all([getShop(slug), getShopPacksNow(slug), currentUser()])
  if (!shop || !packs?.groups.length) notFound()
  const { lines, dropped } = packOrder(packs, picks)
  const group = packs.groups.find((g) => g.products.some((p) => p.variants.some((v) => picks[v.id])))
  // Something ran out, or the link is old: back to the builder with what is still there, never a smaller order in silence.
  if (!lines.length || dropped) {
    const left = writePicks(Object.fromEntries(lines.map((l) => [l.variant.id, l.quantity])))
    redirect(`${builder}#${new URLSearchParams({ ...(group ? { grupo: group.key } : {}), piezas: left })}`)
  }
  if (!isShopClaimed(shop) || (user && shop.clerk_user_id === user.id)) redirect(builder)

  const presentation = resolveMarketPresentation(packs.market === 'us' ? 'us' : 'mx', await getLanguagePreference())
  const copy = (await getDictionary(presentation.language)).buyerCopy
  const money = (cents: number) => formatPresentationCurrency(presentation, cents, packs.currency, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  const total = linesTotal(lines)
  const pieces = lines.reduce((sum, l) => sum + l.quantity, 0)
  const items: CartItem[] = lines.map(({ product, variant, quantity, unitCents }) => ({
    productId: product.id, variantId: variant.id, quantity, price_cents: unitCents, currency: packs.currency,
    sellerId: packs.sellerId, sellerSlug: slug, sellerName: shop.name,
    title: [product.title, sizeLabel(variant)].filter(Boolean).join(', '),
    imageUrl: (isBonetera(slug) ? drawnPicture(product) : null) ?? product.image, listing_type: 'product', paymentMethods: { stripe: false, mp: false },
  }))

  return (
    <BuyerPresentationProvider presentation={presentation} copy={copy}>
      <main className="max-w-[760px] mx-auto px-4 py-5 md:py-8 grid gap-4">
        <Link href={`${builder}#${new URLSearchParams({ ...(group ? { grupo: group.key } : {}), piezas: writePicks(picks) })}`} className="text-sm text-[var(--fg-muted)]">{copy['packs.change']}</Link>
        <section className="border border-[var(--border)] rounded-[var(--r-lg)] bg-[var(--bg-elevated)] p-4">
          <h1 className="text-[22px] font-extrabold">{copy['packs.yours'].replace('{0}', String(pieces))}</h1>
          <p className="text-sm text-[var(--fg-muted)] mb-2">{shop.name}</p>
          <ul>
            {items.map((item) => (
              <li key={item.variantId} className="flex items-center gap-3 py-2 border-t border-[var(--border)]">
                <span className="w-12 h-12 shrink-0 rounded-lg overflow-hidden bg-[var(--bg-sunk)]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary seller-hosted image */}
                  {item.imageUrl && <img src={thumbSrc(item.imageUrl)} alt="" className="w-full h-full object-cover" />}
                </span>
                <span className="flex-1 min-w-0 text-sm font-semibold">{item.title}</span>
                <span className="text-sm text-right tabular-nums"><b>{item.quantity}</b> × {money(item.price_cents)}</span>
              </li>
            ))}
          </ul>
        </section>
        <CheckoutExperience
          isGuest={!user}
          items={items}
          sellerId={packs.sellerId}
          amountCents={total}
          currency={packs.currency}
          originDomain={origin}
          market={packs.market === 'us' ? 'us' : 'mx'}
        />
      </main>
    </BuyerPresentationProvider>
  )
}
