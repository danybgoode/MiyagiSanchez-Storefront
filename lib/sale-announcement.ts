/**
 * What a paid order tells whom — the decision, with no I/O.
 *
 * Stripe, Mercado Pago and the reconcile job each had their own copy of this and they drifted: Mercado Pago's main
 * path never sent anything, and a seller heard nothing when the buyer had left no email. One rule now.
 */
import { shouldEmailBuyer, shouldNotifySellerOfSale } from './in-person/notify-policy'

/** `unavailable` = the claim could not be read or written, which is NOT the same as "someone else announced it". */
export type AnnouncementClaim = 'claimed' | 'already' | 'unavailable'

export type SaleFacts = {
  productId: string
  fulfillmentMethod?: string | null
  buyerEmail: string | null
  /** Stamped by start-checkout on the provider's metadata (`in_person` for a counter sale). */
  source?: string | null
  isSupport?: boolean
}

export type BuyerEmailKind = 'pickup' | 'coordinated' | 'confirmed'
export type SellerEmailKind = 'pickup' | 'coordinated' | 'shipping' | 'sold'

export type SaleAnnouncementPlan =
  | { announce: false }
  | { announce: true; buyer: BuyerEmailKind | null; seller: SellerEmailKind | null }

const COORDINATED = new Set(['none', 'coord', 'rental'])

export function planSaleAnnouncement(sale: SaleFacts, claim: AnnouncementClaim): SaleAnnouncementPlan {
  // An unreadable claim still announces: a repeated email is a nuisance, a paid order nobody hears about is a loss.
  if (claim === 'already') return { announce: false }
  if (sale.isSupport || !sale.productId) return { announce: true, buyer: null, seller: null }

  const method = sale.fulfillmentMethod
  const pickup = method === 'local_pickup'
  const coordinated = !method || COORDINATED.has(method)
  return {
    announce: true,
    buyer: !shouldEmailBuyer({ source: sale.source }, sale.buyerEmail) ? null
      : pickup ? 'pickup' : coordinated ? 'coordinated' : 'confirmed',
    seller: !shouldNotifySellerOfSale({ source: sale.source }) ? null
      : pickup ? 'pickup' : coordinated ? 'coordinated' : method === 'shipping' ? 'shipping' : 'sold',
  }
}

type InsertResult = { error: { code?: string; message?: string } | null }

/** Read the insert's answer: a duplicate key means another delivery won; any other error means we do not know. */
export function claimFromInsert({ error }: InsertResult): AnnouncementClaim {
  if (!error) return 'claimed'
  return error.code === '23505' ? 'already' : 'unavailable'
}
