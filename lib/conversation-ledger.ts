/**
 * Server-side resolver for the read-only transaction ledger behind a conversation
 * (C.1). Shared by GET /api/conversations/[id] (client refresh) and the messages
 * page (initial SSR render) so both seed the SAME projection — no flash on load.
 *
 * Reads the normalized Medusa order the conversation is linked to, so the
 * payment/refund seams see `payment_received` / `buyer_reported_paid` / `return_request`.
 * Never throws and never mutates: any failure degrades to the offer-only view. The pure projection lives in `lib/transaction-ledger.ts`.
 */
import 'server-only'
import { auth } from '@clerk/nextjs/server'
import { buildTransactionLedger, type LedgerOffer, type LedgerOrder, type LedgerView } from '@/lib/transaction-ledger'
import { activeShopHeader } from '@/lib/active-shop'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

export interface ConversationLedger {
  ledger: LedgerView
  /** Order id for the deep-link (Medusa order id). */
  orderId: string | null
}

export async function resolveConversationLedger(
  offer: LedgerOffer | null,
  role: 'buyer' | 'seller',
  /** `marketplace_conversations.medusa_order_id`, set when the sale is announced or a proof is sent. */
  medusaOrderIdHint?: string | null,
): Promise<ConversationLedger> {
  let order: LedgerOrder | null = null
  let orderId: string | null = null

  if (medusaOrderIdHint) {
    try {
      const { getToken } = await auth()
      const clerkJwt = await getToken()
      const endpoint = role === 'seller'
        ? `${MEDUSA_BASE}/store/sellers/me/orders/${medusaOrderIdHint}`
        : `${MEDUSA_BASE}/store/buyer/me/orders/${medusaOrderIdHint}`
      const res = await fetch(endpoint, {
        headers: {
          'x-publishable-api-key': MEDUSA_PUB_KEY,
          ...(clerkJwt ? { Authorization: `Bearer ${clerkJwt}`, ...(await activeShopHeader()) } : {}),
        },
        cache: 'no-store',
      })
      if (res.ok) {
        const { order: medusaOrder } = await res.json() as { order?: Record<string, unknown> }
        if (medusaOrder) {
          order = medusaOrder as LedgerOrder
          orderId = medusaOrderIdHint
        }
      }
    } catch { /* degrade to whatever we already have */ }
  }

  return { ledger: buildTransactionLedger({ offer, order, role }), orderId }
}
