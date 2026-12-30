import 'server-only'
/**
 * Tell people about a paid order, once. Called by the Stripe webhook, the Mercado Pago webhook and the reconcile job
 * (the safety net for a missed notice). The decision is `planSaleAnnouncement`; this file only sends.
 */
import { db } from '@/lib/supabase'
import {
  sendCoordinatedOrderToBuyer,
  sendCoordinatedOrderToSeller,
  sendNewOrderToSeller,
  sendOrderConfirmedToBuyer,
  sendPickupOrderToBuyer,
  sendPickupOrderToSeller,
  sendSaleCompletedToSeller,
} from '@/lib/email'
import { emailMoney, setEmailMarketFromCurrency } from '@/lib/email-market'
import { dispatchToBuyer, dispatchToSeller } from '@/lib/notifications/dispatch'
import { buildBuyerMessage } from '@/lib/notifications/buyer-messages'
import { isEnabled } from '@/lib/flags'
import { buyerOrderPath } from '@/lib/order-link'
import { resolveBuyerClerkId } from '@/lib/order-buyer'
import { formatOfferAmount } from '@/lib/offers'
import { markListingPurchased } from '@/lib/offer-state'
import { maybeRewardReferralOnOrder } from '@/lib/referrals'
import { deliverOrderWebhook } from '@/lib/ucp/webhooks'
import { escapeHtml, tg } from '@/lib/telegram'
import { telegramBuyerLabel } from '@/lib/in-person/notify-policy'
import { isVerifiedCustomDomain } from '@/lib/custom-domain'
import { listingUrlFor } from '@/lib/market-url'
import { getSellableListing, readStockLeft } from '@/lib/sellable-listing'
import { orderMarket } from '@/lib/order-market'
import type { MarketCode } from '@/lib/markets'
import { readDigitalFile, signDigitalFile, type StoredDigitalFile } from '@/lib/digital-file'
import type { CompletedCart } from '@/lib/complete-cart'
import type { EventTicket } from '@/lib/event-ticket-state'
import type { RentalBookingLike } from '@/lib/rental-booking'
import { claimFromInsert, planSaleAnnouncement, type AnnouncementClaim } from '@/lib/sale-announcement'

/** The emailed download link; after it, the buyer downloads from their order. */
const DOWNLOAD_LINK_SECONDS = 48 * 60 * 60

export type PaidSale = {
  order: CompletedCart
  provider: 'stripe' | 'mercadopago'
  via: 'webhook' | 'reconcile'
  productId: string
  offerId?: string | null
  fulfillmentMethod?: string | null
  source?: string | null
  amountCents: number
  currency: string
  buyerEmail: string | null
  buyerName: string | null
  eventTickets: EventTicket[]
  isSupport?: boolean
}

async function claim(sale: PaidSale): Promise<AnnouncementClaim> {
  try {
    const result = claimFromInsert(await db.from('order_announcements')
      .insert({ medusa_order_id: sale.order.orderId, provider: sale.provider, via: sale.via }))
    if (result === 'unavailable') console.error('[sale] announcement claim unavailable; announcing anyway:', sale.order.orderId)
    return result
  } catch (e) {
    console.error('[sale] announcement claim failed; announcing anyway:', sale.order.orderId, e)
    return 'unavailable'
  }
}

/** Fetch listing info from Medusa for email context */
type ListingInfo = {
  title: string
  seller_name: string
  seller_clerk_id?: string
  seller_id: string | null
  seller_phone?: string | null
  seller_whatsapp?: string | null
  pickup_spots?: Array<{ name?: string; address?: string; instructions?: string }>
  digital_file: StoredDigitalFile | null
}

async function getSoldListing(productId: string, market: MarketCode): Promise<ListingInfo | null> {
  try {
    const listing = await getSellableListing(productId, market)
    if (!listing) return null
    const shop = listing.shop
    const shopMeta = (shop?.metadata ?? {}) as Record<string, unknown>
    const settings = (shopMeta.settings ?? {}) as Record<string, unknown>
    const checkout = (settings.checkout ?? {}) as Record<string, unknown>
    const theme    = (settings.theme    ?? {}) as Record<string, unknown>
    const social   = (theme.social      ?? {}) as Record<string, unknown>
    const shipping = (settings.shipping ?? {}) as Record<string, unknown>
    return {
      title: listing.title || 'Producto',
      digital_file: readDigitalFile(listing.metadata),
      seller_name: shop?.name ?? '',
      seller_id: shop?.id ?? null,
      seller_clerk_id: shop?.clerk_user_id ?? undefined,
      seller_phone: checkout.show_phone && checkout.phone ? String(checkout.phone) : null,
      seller_whatsapp: typeof social.whatsapp === 'string'
        ? social.whatsapp
        : typeof checkout.phone === 'string' ? checkout.phone : null,
      pickup_spots: (shipping.pickup_spots ?? []) as ListingInfo['pickup_spots'],
    }
  } catch {
    return null
  }
}

/** Returns whether THIS call announced the sale (false = an earlier delivery already did). */
export async function announceSale(sale: PaidSale): Promise<boolean> {
  const { order, provider, productId, currency, buyerEmail, buyerName, eventTickets } = sale
  const orderId = order.orderId
  const plan = planSaleAnnouncement(sale, await claim(sale))
  if (!plan.announce) return false

  setEmailMarketFromCurrency(currency)

  if (sale.isSupport) {
    const cents = Number((order.metadata.support as { amount_cents?: unknown } | null)?.amount_cents ?? sale.amountCents)
    tg.salePaid(emailMoney(cents, currency), 'Apoyo / contribución', buyerEmail ?? 'comprador', provider)
    return true
  }

  const buyerClerkId = resolveBuyerClerkId(order.buyerClerkId, await isEnabled('notifications.buyer_moneypath_enabled'))
  tg.salePaid(emailMoney(sale.amountCents, currency), productId || 'Producto', telegramBuyerLabel({ source: sale.source }, buyerEmail), provider)
  const market = orderMarket(order.metadata.market_code, currency)
  // Mark the winning offer paid; the other offers close only if that was the last unit.
  await markListingPurchased({ listingId: productId, offerId: sale.offerId ?? undefined, stock: await readStockLeft(productId, market) })
    .catch(e => console.error('[sale] markListingPurchased:', e))
  maybeRewardReferralOnOrder({ buyerClerkUserId: buyerClerkId, buyerEmail }).catch(e => console.error('[sale] referral:', e))

  // The chat where the price was agreed shows its order from here on.
  if (sale.offerId) {
    const { error } = await db.from('marketplace_conversations').update({ medusa_order_id: orderId }).eq('offer_id', sale.offerId)
    if (error) console.error('[sale] could not link the chat to its order:', orderId, error.message)
  }

  const listing = await getSoldListing(productId, market)
  if (!listing) {
    console.error('[sale] listing unreadable, nobody was emailed:', orderId, productId)
    tg.alert(`⚠️ Pedido ${orderId} pagado, pero no se pudo leer el producto: no se avisó por correo.`)
    return true
  }

  // A sale on a shop's own VERIFIED domain keeps that domain in the buyer's email. Order links need a sign-in, so
  // they stay on the platform. The check guards against forged cart metadata.
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://miyagisanchez.com'
  const originDomain = typeof order.metadata.origin_domain === 'string' ? order.metadata.origin_domain : null
  const storeDomain = order.metadata.channel === 'custom_domain' && originDomain && (await isVerifiedCustomDomain(originDomain))
    ? originDomain
    : null
  const listingUrl = listingUrlFor(storeDomain ? `https://${storeDomain}` : siteUrl, productId)
  const common = {
    buyerName,
    listingTitle: listing.title,
    listingUrl,
    amountPaid: formatOfferAmount(sale.amountCents, currency),
    shopName: listing.seller_name,
    personalization: order.personalization,
  }
  if (listing.seller_id) {
    void deliverOrderWebhook(listing.seller_id, {
      orderId, productId, title: listing.title, url: listingUrl, amountCents: sale.amountCents, currency, paymentMethod: provider, buyerEmail, buyerName,
    })
  }
  const rentalBooking = (order.metadata.rental_booking as RentalBookingLike | undefined) ?? null

  if (plan.buyer && buyerEmail) {
    // A private link works on the shop's own domain; an account link needs the platform's sign-in.
    const orderPath = buyerOrderPath(orderId, order.buyerClerkId)
    const orderUrl = `${storeDomain && orderPath.startsWith('/pedido/') ? `https://${storeDomain}` : siteUrl}${orderPath}`
    const contact = { sellerPhone: listing.seller_phone ?? null, sellerWhatsapp: listing.seller_whatsapp ?? null }
    const buyer = { ...common, buyerEmail, eventTickets, storeDomain }
    const spot = listing.pickup_spots?.[0]
    const downloadUrl = listing.digital_file ? await signDigitalFile(listing.digital_file, DOWNLOAD_LINK_SECONDS) : null
    // A file is delivered by the link itself, whatever delivery method the cart carried.
    const kind = downloadUrl ? 'confirmed' : plan.buyer
    const sent = kind === 'pickup'
      ? sendPickupOrderToBuyer({ ...buyer, ...contact, orderUrl, pickupAddress: spot?.address ?? null, pickupInstructions: spot?.instructions ?? null })
      : kind === 'coordinated'
        ? sendCoordinatedOrderToBuyer({ ...buyer, ...contact, orderUrl, rentalBooking, currency })
        : sendOrderConfirmedToBuyer({
            ...buyer,
            orderUrl,
            isDigital: !!downloadUrl,
            digitalDownloadUrl: downloadUrl,
            digitalExpiresAt: downloadUrl ? new Date(Date.now() + DOWNLOAD_LINK_SECONDS * 1000).toISOString() : null,
          })
    sent.catch(e => console.error('[sale] buyer email:', orderId, e))

    // Push and Telegram, by the buyer's own preferences; the email above always goes.
    const msg = buildBuyerMessage('order_confirmed', { listingTitle: listing.title, url: orderUrl, amountPaid: common.amountPaid })
    void dispatchToBuyer({ clerkUserId: buyerClerkId, email: buyerEmail }, { group: 'buyer.compras', push: msg.push, telegram: msg.telegram })
  }

  if (plan.seller && listing.seller_clerk_id) {
    const kind = plan.seller
    const orderUrl = `${siteUrl}/shop/manage/orders/${orderId}`
    void dispatchToSeller(listing.seller_clerk_id, {
      group: 'orders',
      email: (sellerEmail) => {
        const seller = { ...common, sellerEmail, buyerEmail }
        if (kind === 'pickup') return sendPickupOrderToSeller({ ...seller, orderUrl })
        if (kind === 'coordinated') return sendCoordinatedOrderToSeller({ ...seller, orderId, orderUrl, rentalBooking, currency })
        if (kind === 'shipping') return sendNewOrderToSeller({ ...seller, orderId, orderUrl, shippingAddress: null })
        return sendSaleCompletedToSeller({ ...seller, isDigital: !!listing.digital_file })
      },
      push: { kind: 'order', title: '¡Vendiste!', body: `${common.amountPaid} · ${listing.title}`, url: orderUrl },
      telegram:
        `🛒 <b>¡Vendiste!</b>\n${escapeHtml(listing.title)} — <b>${escapeHtml(common.amountPaid)}</b>\n` +
        `Comprador: ${escapeHtml(buyerName || buyerEmail || '')}\n${escapeHtml(orderUrl)}`,
    })
  }
  return true
}
