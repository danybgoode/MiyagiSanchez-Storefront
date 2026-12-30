/**
 * Read-side projection of a shop's configuration for the seller-side MCP
 * `get_store_configuration` tool (Sprint 4 US-1).
 *
 * Rebuilds the Sprint-3 declarative manifest shape from what's persisted on the
 * shop, deliberately omitting everything secret or OAuth-bound: payment keys,
 * SPEI CLABE / bank details, Stripe/MercadoPago tokens, Cal.com API keys, and
 * the agent/webhook secrets. An agent gets back exactly the surface it is
 * allowed to patch (see lib/settings-import.ts · validateConfig) — nothing more.
 */

import { MANUAL_SECTIONS, CONFIG_BLOCKS, type StoreConfigManifest } from './settings-import'
import type { PublicSellerMarket } from './owned-market'

export interface StoreConfigSnapshot {
  /** The declarative, agent-patchable config (mirrors StoreConfigManifest). */
  configuration: StoreConfigManifest
  /** Which declarative blocks currently hold data. */
  configured_blocks: string[]
  /** Sections a config file/patch can't grant — still need a manual step. */
  manual_sections: Array<{ key: string; label: string; why: string }>
  /** Read-only Medusa projection. Never infer this from the shop mirror. */
  operating_market: Pick<PublicSellerMarket, 'market_code' | 'country_code' | 'currency_code' | 'marketplace_status'> | null
}

type ShopProfile = {
  name?: string | null
  description?: string | null
  location?: string | null
  logo_url?: string | null
  metadata?: Record<string, unknown> | null
}

const obj = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined

/** Split a stored "Ciudad, Estado" location string back into city/state. */
function splitLocation(location?: string | null): { city?: string; state?: string } {
  if (!location) return {}
  const parts = location.split(',').map((s) => s.trim()).filter(Boolean)
  if (parts.length >= 2) return { city: parts[0], state: parts.slice(1).join(', ') }
  if (parts.length === 1) return { state: parts[0] }
  return {}
}

import { normalizeSections } from './shop-presentation/sections'

export function buildStoreConfigSnapshot(
  shop: ShopProfile,
  publicSellerMarket: PublicSellerMarket | null = null,
): StoreConfigSnapshot {
  const settings = obj(obj(shop.metadata)?.settings) ?? {}
  const theme = obj(settings.theme) ?? {}
  const social = obj(theme.social)
  const { city, state } = splitLocation(shop.location)

  const configuration: StoreConfigManifest = {}

  // ── profile (name/description/location live as columns; brand bits in theme) ──
  const profile: NonNullable<StoreConfigManifest['profile']> = {}
  if (shop.name) profile.name = shop.name
  if (shop.description) profile.description = shop.description
  if (state) profile.state = state
  if (city) profile.city = city
  if (typeof theme.tagline === 'string' && theme.tagline) profile.tagline = theme.tagline
  if (typeof theme.accent_color === 'string') profile.accent_color = theme.accent_color
  if (shop.logo_url) profile.logo_url = shop.logo_url
  if (typeof theme.banner_url === 'string' && theme.banner_url) profile.banner_url = theme.banner_url
  if (social) {
    const cleaned = Object.fromEntries(
      Object.entries(social).filter(([, v]) => typeof v === 'string' && v),
    ) as NonNullable<NonNullable<StoreConfigManifest['profile']>['social']>
    if (Object.keys(cleaned).length) profile.social = cleaned
  }
  // Own-shop premium presentation (epic 07, Sprint 1) — announcement/hero/
  // theme_preset are siblings of `theme` in the stored tree (not nested in
  // it), so read them off `settings` directly.
  const announcement = obj(settings.announcement)
  if (announcement && typeof announcement.text === 'string' && announcement.text) {
    profile.announcement = {
      text: announcement.text,
      link: typeof announcement.link === 'string' ? announcement.link : undefined,
    }
  }
  const hero = obj(settings.hero)
  if (hero && (hero.mode === 'listings' || hero.mode === 'promo')) {
    const heroOut: NonNullable<StoreConfigManifest['profile']>['hero'] = { mode: hero.mode }
    if (Array.isArray(hero.pinned_listing_ids)) heroOut.pinned_listing_ids = hero.pinned_listing_ids as string[]
    if (typeof hero.promo_image_url === 'string') heroOut.promo_image_url = hero.promo_image_url
    if (typeof hero.promo_cta_text === 'string') heroOut.promo_cta_text = hero.promo_cta_text
    if (typeof hero.promo_cta_link === 'string') heroOut.promo_cta_link = hero.promo_cta_link
    profile.hero = heroOut
  }
  if (typeof settings.theme_preset === 'string' && settings.theme_preset) profile.theme_preset = settings.theme_preset
  if (Object.keys(profile).length) configuration.profile = profile

  // ── presentation (Living Shop, epic 07 · Story 6.1) ──────────────────────────
  // Section order only. How the shop LOOKS is `profile.theme_preset`, already
  // exported above — one field, one place, for agents exactly as for people.
  //
  // Emitted only when the merchant has actually configured something: a snapshot
  // full of defaults would make every shop look customized and would round-trip
  // a decision nobody made.
  const presentation: NonNullable<StoreConfigManifest['presentation']> = {}
  if (settings.sections !== undefined) {
    presentation.sections = normalizeSections(settings.sections)
  }
  if (Object.keys(presentation).length) configuration.presentation = presentation

  // ── pass-through declarative blocks (already secret-free) ─────────────────────
  const shipping = obj(settings.shipping)
  if (shipping && Object.keys(shipping).length) configuration.shipping = shipping as StoreConfigManifest['shipping']
  const offers = obj(settings.offers)
  if (offers && Object.keys(offers).length) configuration.offers = offers as StoreConfigManifest['offers']
  const notifications = obj(settings.notifications)
  if (notifications && Object.keys(notifications).length) configuration.notifications = notifications as StoreConfigManifest['notifications']
  const orders = obj(settings.orders)
  if (orders && Object.keys(orders).length) configuration.orders = orders as StoreConfigManifest['orders']
  const returns = obj(settings.returns_policy)
  if (returns && Object.keys(returns).length) configuration.returns_policy = returns as StoreConfigManifest['returns_policy']
  const scheduling = obj(settings.scheduling)
  if (scheduling && Array.isArray(scheduling.links)) configuration.scheduling = scheduling as StoreConfigManifest['scheduling']

  // Own-shop premium presentation (epic 07, Sprint 3) — Acerca + FAQ. No
  // `returns_policy` duplication here — that block above already covers
  // Políticas.
  const content: NonNullable<StoreConfigManifest['content']> = {}
  const about = obj(settings.about)
  if (about && typeof about.body === 'string' && about.body) content.about = { body: about.body }
  const faq = obj(settings.faq)
  if (faq && Array.isArray(faq.items) && faq.items.length) content.faq = { items: faq.items as Array<{ question: string; answer: string }> }
  if (Object.keys(content).length) configuration.content = content

  // ── support / checkout (mcp-parity-core S4) — explicit SECRET-FREE
  // projections, never a raw pass-through: settings.checkout also holds
  // bank_transfer (a real CLABE) and contact_email, which must never reach an
  // agent-readable snapshot. support settings carry nothing sensitive.
  const support = obj(settings.support)
  if (support && Object.keys(support).length) {
    configuration.support = {
      ...(typeof support.enabled === 'boolean' ? { enabled: support.enabled } : {}),
      ...(Array.isArray(support.preset_amount_cents) ? { preset_amount_cents: support.preset_amount_cents as number[] } : {}),
      ...(typeof support.custom_min_cents === 'number' ? { custom_min_cents: support.custom_min_cents } : {}),
      ...(typeof support.custom_max_cents === 'number' ? { custom_max_cents: support.custom_max_cents } : {}),
      ...(typeof support.currency === 'string' ? { currency: support.currency } : {}),
      ...(support.default_visibility === 'private' || support.default_visibility === 'public'
        ? { default_visibility: support.default_visibility } : {}),
    }
  }
  const checkoutStored = obj(settings.checkout)
  if (checkoutStored) {
    const co: NonNullable<StoreConfigManifest['checkout']> = {}
    if (checkoutStored.escrow_mode === 'off' || checkoutStored.escrow_mode === 'optional' || checkoutStored.escrow_mode === 'required') {
      co.escrow_mode = checkoutStored.escrow_mode
    }
    if (typeof checkoutStored.whatsapp_cta === 'boolean') co.whatsapp_cta = checkoutStored.whatsapp_cta
    if (typeof checkoutStored.show_phone === 'boolean') co.show_phone = checkoutStored.show_phone
    const cash = obj(checkoutStored.cash_pickup)
    if (cash && typeof cash.enabled === 'boolean') co.cash_pickup = { enabled: cash.enabled }
    if (Object.keys(co).length) configuration.checkout = co
  }

  const configured_blocks = CONFIG_BLOCKS
    .map((b) => b.key)
    .filter((k) => configuration[k] !== undefined)
    .map(String)

  return {
    configuration,
    configured_blocks,
    manual_sections: MANUAL_SECTIONS,
    operating_market: publicSellerMarket
      ? {
          market_code: publicSellerMarket.market_code,
          country_code: publicSellerMarket.country_code,
          currency_code: publicSellerMarket.currency_code,
          marketplace_status: publicSellerMarket.marketplace_status,
        }
      : null,
  }
}
