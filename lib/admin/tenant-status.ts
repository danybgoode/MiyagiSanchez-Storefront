/**
 * lib/admin/tenant-status.ts
 *
 * The admin's client for the Medusa seller lifecycle
 * (tenant-lifecycle-admin · D8, S3.3).
 *
 * ── EVERY WRITE GOES THROUGH MEDUSA ───────────────────────────────────────────
 * This module never touches `marketplace_shops` to change a status. Medusa owns the
 * seller (AGENTS rule 1), the internal route owns the transition, and the mirror is a
 * display projection that gets refreshed FROM Medusa afterwards — never written first
 * and reconciled later. That ordering is `admin-consolidation`'s D4 and this epic's
 * D8, and it is what keeps the directory a strict read-model over canonical ids.
 *
 * ── THREE STATES ON EVERY READ ────────────────────────────────────────────────
 * A read returns the status, or `null` for "there is no such seller", or
 * `'unavailable'` when the backend could not be reached. The admin renders the third
 * as *no disponible* rather than as *activa* — this is the screen an operator uses to
 * decide whether to intervene, so a confident falsehood here is the expensive kind.
 */
import 'server-only'
import { parseSellerStatus, type SellerStatus } from '@/lib/seller-status'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const INTERNAL_SECRET = process.env.MEDUSA_INTERNAL_SECRET ?? ''

/** Bounded: the directory fans this across every shop. */
const TIMEOUT_MS = 5_000

/**
 * Statuses that mean "we do not know", not "it failed".
 *
 * A gateway can answer these AFTER Medusa committed the change, so a retry would hit
 * an already-changed seller. 4xx stays a definite failure — those are authored by
 * Medusa itself, which by definition did not act.
 */
const AMBIGUOUS_STATUSES = new Set([502, 503, 504])

export type TenantStatusRead =
  | { readonly state: 'resolved'; readonly status: SellerStatus; readonly pausedLinkCount: number }
  /** The mirror row has no Medusa seller id: a scraped gem nobody imported yet. */
  | { readonly state: 'not_imported' }
  /** Medusa was ASKED and said no such seller: an orphaned mirror row. */
  | { readonly state: 'absent' }
  | { readonly state: 'unavailable'; readonly reason: string }

/**
 * Flatten a read into the value the directory row carries.
 *
 * `not_imported` and `absent` are kept apart deliberately. A scraped gem that nobody
 * has imported is a NORMAL state — most of the directory's unclaimed rows are exactly
 * that — while an id that Medusa denies is a genuine orphan needing repair. The first
 * revision collapsed them, so every un-imported gem appeared under "Sin vendedor en
 * Medusa" in the attention filter, burying the real orphans in noise.
 */
export function statusForRow(
  read: TenantStatusRead,
): SellerStatus | 'not_imported' | 'absent' | 'unavailable' {
  return read.state === 'resolved' ? read.status : read.state
}

export async function readSellerStatus(
  medusaSellerId: string | null | undefined,
): Promise<TenantStatusRead> {
  if (!medusaSellerId) return { state: 'not_imported' }
  if (!INTERNAL_SECRET) {
    // An unconfigured secret is an OPERATOR fault, and saying "unavailable" is the
    // honest answer. Reporting every shop as active because we hold no credential
    // would be exactly the confident-empty-result failure AGENTS rule 5 forbids.
    return { state: 'unavailable', reason: 'MEDUSA_INTERNAL_SECRET is not configured' }
  }
  try {
    const res = await fetch(`${MEDUSA_BASE}/internal/sellers/${encodeURIComponent(medusaSellerId)}/status`, {
      headers: { 'x-internal-secret': INTERNAL_SECRET },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status === 404) return { state: 'absent' }
    if (!res.ok) return { state: 'unavailable', reason: `HTTP ${res.status}` }
    const body = (await res.json()) as {
      status?: unknown
      readable?: unknown
      paused_link_count?: unknown
    }
    // The route reports `readable: false` when the stored value could not be parsed.
    // CHECK IT — the header documented this contract and the first revision ignored
    // it, so `{ status: 'active', readable: false }` would have rendered a false
    // green "Activa" and enabled lifecycle actions against an unknown state.
    if (body.readable === false) {
      return { state: 'unavailable', reason: 'backend reports the stored status is unreadable' }
    }
    const status = parseSellerStatus(body.status)
    if (!status) return { state: 'unavailable', reason: 'seller status is unreadable' }
    return {
      state: 'resolved',
      status,
      pausedLinkCount: Number.isFinite(body.paused_link_count) ? Number(body.paused_link_count) : 0,
    }
  } catch (err) {
    return { state: 'unavailable', reason: err instanceof Error ? err.message : String(err) }
  }
}

export type StatusChangeResult =
  | {
      /**
       * The request did not complete and we DO NOT KNOW whether it applied.
       *
       * Distinct from `ok: false`, which means it definitely did not. A timeout is
       * the dangerous case: Medusa may have committed the unlink and lost the
       * response, so telling the operator "el cambio NO se aplicó" invites a retry
       * against a shop that is already paused. The first revision said exactly that
       * — introduced while fixing the English-passthrough finding one round earlier.
       */
      readonly ok: 'unknown'
      readonly message: string
    }
  | {
      readonly ok: true
      readonly from: SellerStatus
      readonly to: SellerStatus
      readonly unlinked: number
      readonly restored: number
      readonly missingProducts: string[]
      /** False when the backend could not replay everything it recorded. */
      readonly complete: boolean
    }
  | { readonly ok: false; readonly status: number; readonly message: string }

/**
 * Change a seller's lifecycle status through Medusa.
 *
 * The backend makes every decision — what to unlink, what to relink, whether the
 * transition is even legal. This function transports a request and reports the
 * answer verbatim, INCLUDING an incomplete outcome: a partial restore comes back
 * `complete: false` and the admin says so, because "the shop is back" when some of
 * its products are not is the report-must-match-what-happened failure.
 */
export async function changeSellerStatus(input: {
  medusaSellerId: string
  status: SellerStatus
  reason: string
}): Promise<StatusChangeResult> {
  if (!INTERNAL_SECRET) {
    return { ok: false, status: 503, message: 'No se puede contactar al backend de comercio.' }
  }
  try {
    const res = await fetch(
      `${MEDUSA_BASE}/internal/sellers/${encodeURIComponent(input.medusaSellerId)}/status`,
      {
        method: 'POST',
        headers: { 'x-internal-secret': INTERNAL_SECRET, 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000), // unlinking a large catalog is not instant
        body: JSON.stringify({ status: input.status, reason: input.reason }),
      },
    )
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (!res.ok) {
      // A GATEWAY status is ambiguous, not a refusal. 502/503/504 can come from a
      // proxy in front of Medusa AFTER it committed the change — a deletion that
      // succeeded and whose response died in transit looks identical to one that
      // never ran. Only a status Medusa itself authors (4xx) is a definite failure.
      if (AMBIGUOUS_STATUSES.has(res.status)) {
        await redrawAgencies()
        return {
          ok: 'unknown',
          message: 'El backend devolvió un error de puerta de enlace, así que NO sabemos si el '
            + 'cambio se aplicó. Recarga y verifica el estado de la tienda antes de reintentar.',
        }
      }
      // The backend's own message is es-MX for the cases it authors deliberately
      // (a refused transition, a missing seller). Anything else — a proxy error page,
      // a framework default — is English runtime text that must not reach a Spanish
      // admin screen verbatim, so it is replaced by copy that says what to do.
      return { ok: false, status: res.status, message: refusalCopy(res.status, body?.message) }
    }

    // VALIDATE THE SUCCESS PAYLOAD. A 2xx is not a contract: malformed JSON, a
    // missing field, or a status this deploy has never heard of (the backend ships
    // separately and may add one) would otherwise be reported as a completed change
    // — and `from`/`to` would silently default to whatever was REQUESTED, so the
    // screen would show the operator their own intent as though it were the result.
    // `complete` is the sharpest case: `body?.complete !== false` treats a MISSING
    // field as complete, so a truncated response would render a partial restore as
    // "listo".
    const from = parseSellerStatus(body?.from)
    const to = parseSellerStatus(body?.to)
    // An INCOMPLETE outcome must carry a USABLE product list. `Array.isArray` alone
    // was not enough: `[null]` passed, filtered to `[]`, and rendered "0 producto(s)
    // ya no existen ()" — a warning that names nothing, which is worse than no
    // warning because it looks answered. Every entry must be a string, and there must
    // be at least one, or we do not have the report we are claiming to relay.
    const missingRaw = body?.missing_products
    const missingIsUsable = body?.complete !== false
      || (Array.isArray(missingRaw)
        && missingRaw.length > 0
        && missingRaw.every((id) => typeof id === 'string' && id !== ''))
    const countsUsable = Number.isFinite(body?.unlinked) && Number.isFinite(body?.restored)
    if (!from || !to || typeof body?.complete !== 'boolean' || !missingIsUsable || !countsUsable) {
      // UNKNOWN, not a failure. Medusa returned 2xx, so it very likely APPLIED the
      // change and merely described it in a way we cannot read — a truncated body, or
      // a forward-version payload from a backend that deployed ahead of us. Calling
      // that `ok: false` would invite a retry against a shop that is already paused
      // or deleted. Same lesson as the timeout, one layer further in.
      await redrawAgencies()
      return {
        ok: 'unknown',
        message: 'El backend respondió algo que no entendemos, así que NO sabemos si el cambio '
          + 'se aplicó. Recarga y verifica el estado de la tienda antes de reintentar.',
      }
    }

    await redrawAgencies()
    return {
      ok: true,
      from,
      to,
      // Validated above — never a silent 0 standing in for a number we did not get.
      unlinked: Number(body.unlinked),
      restored: Number(body.restored),
      // Validated above when `complete` is false; the filter is belt-and-braces for
      // the complete case, where an empty list is legitimate.
      missingProducts: Array.isArray(missingRaw)
        ? (missingRaw as unknown[]).filter((id): id is string => typeof id === 'string' && id !== '')
        : [],
      complete: body.complete,
    }
  } catch (err) {
    // A timeout or a network failure produces English runtime text ("The operation
    // was aborted"). Logged for us, never shown to the operator.
    console.warn('[tenant-status] change failed:', err)
    await redrawAgencies()
    return {
      ok: 'unknown',
      message: 'Se perdió la conexión con el backend antes de recibir respuesta. '
        + 'NO sabemos si el cambio se aplicó: recarga y verifica el estado de la tienda antes de reintentar.',
    }
  }
}

/**
 * es-MX copy for a refusal.
 *
 * The backend authors Spanish messages for the refusals it means (an illegal
 * transition, an unknown seller). A message that is not obviously ours is treated as
 * runtime noise and replaced — an English stack fragment on an admin screen tells an
 * operator nothing about what to do next.
 */
function refusalCopy(status: number, backendMessage: unknown): string {
  if (typeof backendMessage === 'string' && backendMessage && /[áéíóúñ¿¡]/i.test(backendMessage)) {
    return backendMessage
  }
  if (status === 409) return 'Ese cambio de estado no es válido para esta tienda.'
  if (status === 404) return 'Medusa no encontró esta tienda.'
  if (status === 400) return 'La petición no era válida.'
  if (status >= 500) return 'El backend de comercio falló. El cambio pudo no aplicarse; verifica antes de reintentar.'
  return `No se pudo cambiar el estado (error ${status}).`
}

/** A real estate agency's site is a saved page: redraw it, also when the change MAY have applied, or it stays as it was for an hour. */
async function redrawAgencies(): Promise<void> {
  await import('next/cache').then((c) => c.revalidateTag('estate', { expire: 0 })).catch(() => {})
}
