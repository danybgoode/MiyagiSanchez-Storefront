import 'server-only'
/** The one call to the backend that holds the agency's Mercado Libre account (D11). Three answers: done, refused with a reason, unreachable. */
import { getMedusaInternalBaseUrl } from '@/lib/medusa-internal'

import { readReply, type ClassifiedReply } from './ml-state'

export type { ClassifiedReply }
export async function classifiedCall<T>(sellerSlug: string, body: Record<string, unknown>): Promise<ClassifiedReply<T>> {
  const secret = process.env.MEDUSA_INTERNAL_SECRET
  if (!secret) return { ok: false, code: 'ML_UNAVAILABLE', message: '' }
  try {
    const res = await fetch(`${getMedusaInternalBaseUrl()}/internal/ml/classifieds`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-secret': secret }, body: JSON.stringify({ seller_slug: sellerSlug, ...body }), cache: 'no-store', signal: AbortSignal.timeout(45_000),
    })
    return readReply<T>(body.action, res.ok, await res.json().catch(() => null))
  } catch {
    return { ok: false, code: 'UNREACHABLE', message: '' }
  }
}
export interface MlLead { id: string; item_id: string; name: string; email: string | null; phone: string | null; type: string; created_at: string | null; text: string | null; unread: boolean }
