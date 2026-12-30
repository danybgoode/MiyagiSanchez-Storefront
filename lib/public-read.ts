import 'server-only'

import { isShopClaimed, type ClaimableShop } from '@/lib/claim'
import { isShopPreviewPrivateForShop } from '@/lib/preview-access'
import { briefMemory } from '@/lib/brief-memory'

export const PUBLIC_READ_PREFIX = '/internal-public-read'
export const PUBLIC_PREVIEW_PREFIX = '/internal-owner-preview'

export type PublicReadChannel = 'marketplace' | 'subdomain' | 'embed'

export function isPublicReadChannel(value: string): value is PublicReadChannel {
  return value === 'marketplace' || value === 'subdomain' || value === 'embed'
}

export type PublicReadShop = ClaimableShop & {
  slug: string
  clerk_user_id: string | null
}

export type PublicReadEligibility =
  | { eligible: true }
  | { eligible: false; reason: 'unclaimed' | 'preview-private' }

/**
 * D10/D19 cache eligibility. This composes the shipped claim and preview-access
 * rules; it deliberately defines no competing privacy or ownership predicate.
 */
export async function publicReadEligibility(
  shop: PublicReadShop,
): Promise<PublicReadEligibility> {
  // Claim first: it needs no database read, and an unclaimed shop is never eligible whatever its preview says. The
  // other order cost every visit to an unclaimed shop two Supabase trips (~160 ms each from the VM) for no decision.
  if (!isShopClaimed(shop)) return { eligible: false, reason: 'unclaimed' }
  if (await isShopPreviewPrivateForShop(shop)) {
    return { eligible: false, reason: 'preview-private' }
  }
  return { eligible: true }
}

const eligibleSlugs = briefMemory<string>({ ms: 20_000 })

/**
 * The slug of the shop behind `key` when its saved page may be shown, else null. A yes is remembered for 20 seconds:
 * asking cost one or two database trips (~160 ms each from the VM) on every single visit, more than the page itself.
 * The page checks privacy again whenever it is rebuilt, so a shop that goes private is at most 20 seconds behind.
 */
export function eligibleShopSlug(key: string, lookup: () => Promise<PublicReadShop | null>): Promise<string | null> {
  return eligibleSlugs(key, async () => {
    const shop = await lookup()
    return shop && (await publicReadEligibility(shop)).eligible ? shop.slug : null
  })
}

export function publicReadPath(args: {
  channel: PublicReadChannel
  identity: string
  shopSlug: string
  surface: 'shop' | 'listing'
  tail?: string
}): string {
  const base = [
    PUBLIC_READ_PREFIX,
    encodeURIComponent(args.channel),
    encodeURIComponent(args.identity),
    encodeURIComponent(args.shopSlug),
    args.surface,
  ].join('/')
  return args.tail ? `${base}/${args.tail.split('/').map(encodeURIComponent).join('/')}` : base
}

export function isInternalPublicPath(pathname: string): boolean {
  return pathname === PUBLIC_READ_PREFIX ||
    pathname.startsWith(`${PUBLIC_READ_PREFIX}/`) ||
    pathname === PUBLIC_PREVIEW_PREFIX ||
    pathname.startsWith(`${PUBLIC_PREVIEW_PREFIX}/`)
}
