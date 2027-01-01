/**
 * How often one visitor (or shop, or device) may do a thing.
 *
 * Counted in this process's memory. Production is one web container, so that is the whole picture, and a deploy
 * starting the counts again is harmless. It used to count in Upstash, whose address was empty on the VM; with none, every
 * limit let everything through and nobody could tell (found 2026-12-30). There is nothing left to configure or to lose.
 * If the site ever runs as several containers, each one counts its own share: move this to the VM's Redis then.
 *
 * Identifiers are usually the visitor's IP; the proxy sets it from Cloudflare (root repo, infra/oci/miyagi.caddy).
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** [how many, in how long] */
const LIMITS = {
  // Offers: max 10 per IP per hour — prevents spam offers
  offers: [10, HOUR],
  // Stamps: max 30 per IP per 10 min — prevents message spam
  stamps: [30, 10 * MINUTE],
  // Checkout: max 20 per IP per 10 min — prevents checkout abuse
  checkout: [20, 10 * MINUTE],
  // MCP: max 120 per IP per minute — per-agent reasonable limit
  mcp: [120, MINUTE],
  // Partner-shaped credentials need a track lookup while recruiting is OFF so
  // an operator can be rolled back before the shared MCP bucket. Keep that
  // pre-auth DB work independently bounded; exhaustion degrades to the same
  // generic unauthorized result for every partner-shaped credential.
  mcp_partner_preflight: [120, MINUTE],
  // Supply import: max 5 batch imports per IP per hour — prevents bulk abuse
  supply_import: [5, HOUR],
  // Catalog AI extract: max 15 paste-extractions per IP per hour — each call hits
  // a paid LLM, so keep it tight while still allowing real onboarding iteration.
  catalog_extract: [15, HOUR],
  // Embed widget: max 240 reads per IP per minute — the widget is public and
  // scriptable from any page, so it needs a ceiling, but generous enough for a
  // busy page rendering several cards. Only applied to embed-marked requests, so
  // it never throttles the marketplace or AI agents.
  embed: [240, MINUTE],
  // Telegram inbound webhook: max 30 /start redemptions per CHAT per minute. Keyed
  // by chat_id, not IP — every webhook call shares Telegram's server IPs, so an IP
  // bucket would throttle all sellers at once. Caps one user's /start spam only.
  telegram_webhook: [30, MINUTE],
  // Telegram link minting: max 10 deep-links per seller per 10 min — prevents a
  // seller hammering "Conecta Telegram" into a pile of live tokens.
  telegram_link: [10, 10 * MINUTE],
  // Promoter applications: max 5 submissions per IP per hour — a public, unauthenticated
  // form, so this is the primary anti-spam backstop alongside the honeypot.
  promoter_apply: [5, HOUR],
  // Public claim requests can email an address supplied by the visitor.
  claim_request: [5, HOUR],
  // Tiendas Fundadoras public application: max 5 submissions per IP per hour —
  // same shape as promoter_apply (a public, unauthenticated form), the primary
  // anti-spam backstop alongside the honeypot.
  fundadoras_apply: [5, HOUR],
  // Tiendas Fundadoras FUNNEL pings (view/start/validation_failed) — a SEPARATE,
  // looser bucket from the application above. A page load + a fumbled form fires
  // several cheap telemetry events; sharing the 5/hour apply budget would let
  // those pings 429 the real application (worse behind one NAT/carrier IP). This
  // bucket is generous because the events are observability, not a write.
  fundadoras_track: [60, HOUR],
  // Artwork upload: max 20 per IP per 10 min — a fully public, unauthenticated
  // guest-upload surface (custom-print-products S3), generous enough for a
  // buyer retrying a slow mobile upload without opening the door to abuse.
  artwork_upload: [20, 10 * MINUTE],
  // Relationship intake: max 60 writes per IP per 10 min — founding-merchant
  // field capture (activation-crm S1.2/S1.3). Deliberately its OWN bucket, not
  // shared with `checkout` — the intake step alone can burn a save on every
  // field-blur plus a consent check per preview, and `checkout` is shared with
  // all six `/api/promoter/close/*` MONEY routes (20/10min). Sharing the two
  // would let a busy field session for one merchant rate-limit the promoter
  // out of charging a DIFFERENT merchant's card (activation-crm S1 review A13).
  relationship: [60, 10 * MINUTE],
  // Comparador shop-URL analyzer: max 8 analyses per IP per 10 min — a fully
  // public, unauthenticated, anonymous surface that triggers a server-side
  // external fetch of a caller-supplied URL (cost-comparator-homepage S3 ·
  // US-3.1). Tight enough to blunt someone using it as a free URL-fetch proxy,
  // generous enough for a merchant/consultant retrying a slow shop or trying a
  // couple of competitors back to back.
  comparator_analyze: [8, 10 * MINUTE],
  // Prompt-to-shop generation bursts (epic prompt-to-shop D5). Two buckets because one is not enough: per IP
  // catches a script cycling device cookies, per device catches one phone hammering «Otra versión».
  // The HARD caps are the Supabase allowance and the daily budget, which fail closed.
  // The IP bucket is generous because a market stall's whole carrier NAT can share one address.
  p2s_generate_ip: [30, HOUR],
  p2s_generate_device: [6, 10 * MINUTE],
  // The bulk importer's prohibited-goods screen (one-front-door-both-markets D20, Codex security PR #501): each batch
  // of ≤ 25 rows costs one or two TypeSafe calls, so one seller cannot drain the shared screening quota. 120 batches an
  // hour is 3,000 rows — ten times the largest catalog the importer takes in one go.
  sell_import: [120, HOUR],
  // The Puesto's «Publicar» (epic puesto-tier): each one may open a shop, screen one row and pull one photo. 60 an hour
  // is four times a Puesto's whole 15-listing cap; past it someone is scripting the button.
  puesto_publish: [60, HOUR],
  // Intake bursts (one-front-door-both-markets D6–D8): a photo, a file or a store link in the describe box. The same
  // two buckets as generation. The link intake is an outbound fetch of a URL the visitor typed, so the IP bucket is
  // what keeps it from being used to hammer someone else's site through us.
  p2s_intake_ip: [20, HOUR],
  p2s_intake_device: [6, 10 * MINUTE],
  // «Mándame el enlace» (prompt-to-shop S3.1): each request emails an address the requester typed. Five an hour per IP
  // bounds anyone using it to fill a stranger's inbox; a merchant needs one.
  p2s_mail_link: [5, HOUR],
  // Per device as well, like p2s_generate_device: a carrier NAT shares one IP across a market, so the IP bucket
  // alone is either too loose for one phone or too tight for the stall next to it.
  p2s_mail_link_device: [3, HOUR],
  // Prompt-to-shop photo → product (S4.2, D5). Each analysis is one paid Gemini vision call, and it runs BEFORE the
  // merchant confirms, so the monthly photo allowance (spent at confirm, fails closed) does not bound it. This burst
  // bucket does, per user: 12 analyses in 10 minutes covers a merchant photographing a shelf, retakes included.
  // The hard monthly cap is the allowance row.
  p2s_photo: [12, 10 * MINUTE],
  // The shop's chat (business-infrastructure S4, D14). Each message is one paid model call. Per IP: a buyer asking a
  // handful of questions fits 20 in 10 minutes; a script does not. Per shop: one shop's chat cannot be used to drain the
  // day's budget in a burst. The hard caps are the daily allowance rows
  // (`spend_ai_allowance`, per shop and global) that fail CLOSED.
  shop_chat_ip: [20, 10 * MINUTE],
  shop_chat_shop: [60, 10 * MINUTE],
  // Leaving a question for the shop (business-infrastructure S5): each one EMAILS the owner, so far tighter than chat
  // turns. Per IP: 5 an hour. Per shop: 30 a day — a busy day of real questions, not a flood (PR #470 review).
  shop_chat_leave_ip: [5, HOUR],
  shop_chat_leave_shop: [30, 24 * HOUR],
  // Share kit catalog PDF (share-kit D16). Charged on a cache MISS only — a cached PDF costs one R2 read, a miss costs a
  // headless-Chromium render on the VM. Per shop: a merchant editing and re-downloading all afternoon still fits 6 an
  // hour. Per IP: one visitor cannot walk the shop list rendering every catalog.
  // The renderer's own one-at-a-time queue (services/print-pdf, D14) is the hard bound.
  catalog_pdf_shop: [6, HOUR],
  catalog_pdf_ip: [10, HOUR],
  // Real estate enquiries (epic real-estate-agency D5): a buyer may ask about several homes in one sitting. Per site, a
  // ceiling no real day reaches, so a script with many addresses cannot fill her phone.
  estate_lead: [8, HOUR],
  estate_lead_site: [200, HOUR],
  // Photos through a one-time link: 30 fit in a property, plus retries.
  // Asking an address whether it wants an agency's alerts.
  estate_invite: [10, HOUR],
  estate_photo: [90, HOUR],
} as const satisfies Record<string, readonly [number, number]>

export type LimitKey = keyof typeof LIMITS

export type LimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfter: number; limit: number; remaining: number }

/** `key:identifier` → when each allowed request stops counting, oldest first. Never longer than its limit. */
// On globalThis because Next may load this module once per route bundle, and some limits span routes.
const store = globalThis as typeof globalThis & { __rateLimits?: Map<string, number[]> }
const seen: Map<string, number[]> = (store.__rateLimits ??= new Map())
const NO_ADDRESS = '127.0.0.1'
const MAX_TRACKED = 50_000

function decide(key: LimitKey, identifier: string, now: number, record: boolean): LimitDecision {
  // The proxy always sets the visitor's address, so none means a call from inside the server: not one busy visitor.
  if (identifier === NO_ADDRESS) return { allowed: true }
  const [limit, windowMs] = LIMITS[key]
  const id = `${key}:${identifier}`
  const live = (seen.get(id) ?? []).filter((expires) => expires > now)
  if (live.length >= limit) return { allowed: false, retryAfter: Math.ceil((live[0] - now) / 1000), limit, remaining: 0 }
  if (record) {
    seen.delete(id) // re-inserted last, so the first entries are always the least recently used
    seen.set(id, [...live, now + windowMs])
    if (seen.size > MAX_TRACKED) for (const old of seen.keys()) {
      if (seen.size <= MAX_TRACKED * 0.9) break
      seen.delete(old)
    }
  }
  return { allowed: true }
}

/** Read the current bucket without adding a request. */
export async function peekRateLimit(key: LimitKey, identifier: string, now = Date.now()): Promise<LimitDecision> {
  return decide(key, identifier, now, false)
}

/** Count this request. A refused one is not counted, so waiting `retryAfter` seconds is always enough. */
export async function checkRateLimit(key: LimitKey, identifier: string, now = Date.now()): Promise<LimitDecision> {
  return decide(key, identifier, now, true)
}

/**
 * Get the real IP from a Next.js request, from the headers our proxy sets.
 */
export function getClientIp(req: Request): string {
  const headers = new Headers((req as Request & { headers: Headers }).headers)
  return (
    headers.get('x-real-ip') ??
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    NO_ADDRESS
  )
}
