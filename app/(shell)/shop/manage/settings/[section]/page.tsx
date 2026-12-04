import { getMySeller } from '@/lib/get-my-seller'
import { assistantsMayRead } from '@/lib/us-board'
import { redirect, notFound } from 'next/navigation'
import { currentUser } from '@clerk/nextjs/server'
import { db } from '@/lib/supabase'
import dynamic from 'next/dynamic'
import { SellerBreadcrumb } from '../../SellerBreadcrumb'
import { isValidSection, sectionTitle } from '@/lib/shop-settings/taxonomy'
import { hasEnviaGrant } from '@/lib/envia-grant'
import { isEnabled } from '@/lib/flags'
import { getShopListings } from '@/lib/listings'
import type { PagosInitial } from '../_sections/Pagos'
import type {
  ReturnsPolicySettings, SettingsTree, OffersSettings, OrdersSettings, NotificationsSettings,
} from '@/lib/shop-settings/types'
import type { Metadata } from 'next'

// Per-section registry. Every section now lives in its own component, code-split
// into its own chunk via next/dynamic (the 4,200-line monolith was deleted in
// Sprint 4). `isValidSection()` gates the route to exactly these slugs, so the
// switch in renderExtracted() is total — there is no fallback.
//
// `canal` is no longer a slug here (catalog-management S6.2 — federation moved
// to /shop/manage/canal-propio, a redirect below covers the old URL); `apoyo`
// (the support widget) is its replacement.
const Devoluciones    = dynamic(() => import('../_sections/Devoluciones'))
const Perfil          = dynamic(() => import('../_sections/Perfil'))
const Diseno          = dynamic(() => import('../_sections/Diseno'))
const Paginas         = dynamic(() => import('../_sections/Paginas'))
const Negociacion     = dynamic(() => import('../_sections/Negociacion'))
const Envios          = dynamic(() => import('../_sections/Envios'))
const Citas           = dynamic(() => import('../_sections/Citas'))
const Pedidos         = dynamic(() => import('../_sections/Pedidos'))
const Notificaciones  = dynamic(() => import('../_sections/Notificaciones'))
const Pagos           = dynamic(() => import('../_sections/Pagos'))
const Apoyo           = dynamic(() => import('../_sections/Apoyo'))
const Agentes         = dynamic(() => import('../_sections/Agentes'))

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params
  const title = sectionTitle(section)
  return { title: title ? `${title} — Configuración` : 'Configuración' }
}

export default async function SettingsSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>
  searchParams: Promise<Record<string, string>>
}) {
  const [{ section }, sp] = await Promise.all([params, searchParams])
  // Federation (custom domain/subdomain/embed/agents) moved to its own page
  // under Catálogo (catalog-management S6.2) — redirect the old URL rather
  // than 404 a bookmarked/shared DNS-instructions link.
  if (section === 'canal') redirect('/shop/manage/canal-propio')
  if (!isValidSection(section)) notFound()

  const stripeError = sp.stripe === 'error' ? (sp.reason ?? 'Error desconocido al conectar Stripe.') : null
  const mpError = sp.mp === 'error' ? (sp.reason ?? 'Error desconocido al conectar Mercado Pago.') : null
  const user = await currentUser()
  if (!user) redirect('/sign-in')

  // The market from the seller, never the mirror row: our own first US shop predates the mirrored market field.
  const mySeller = await getMySeller()
  const market = mySeller?.market ?? 'mx'

  const { data: shop } = await db
    .from('marketplace_shops')
    .select('id, slug, name, description, location, logo_url, metadata, mp_enabled, ucp_webhook_url, ucp_webhook_secret, calcom_api_key, custom_domain, custom_domain_verified')
    .eq('clerk_user_id', user.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (!shop) redirect('/sell')
  // Narrowed alias — `shop` loses its non-null narrowing inside the nested
  // renderExtracted() closure, so capture it here where it's known non-null.
  const shopData = shop

  // Platform Envía kill-switch (shipping.envia_enabled, default OFF / fail-open).
  // Server-evaluated only for the Envíos section; when off, the section shows a
  // banner that automatic Envía shipping is paused platform-wide (the backend is
  // the real enforcement — this is cosmetic). Don't read it elsewhere.
  const platformEnviaEnabled = section === 'envios'
    ? await isEnabled('shipping.envia_enabled')
    : true

  // Envía comp-grant (shipping-provider-expansion · Sprint 2:
  // seller.metadata.envia_grant on the Medusa seller). Resolved only for the
  // Envíos section — lets a granted shop's banner + toggle stay live even
  // while the platform flag above is OFF for everyone else. Cosmetic only;
  // the backend (enviaKillGate) is the real gate.
  const grantedEnviaEnabled = section === 'envios'
    ? await hasEnviaGrant((shop.metadata as Record<string, unknown> | null)?.medusa_seller_id as string | undefined)
    : false

  // Correos de México (shipping-provider-expansion · Sprint 3: shipping.correos_enabled,
  // default OFF / fail-open). No comp-grant for this provider — just the platform flag,
  // resolved only for the Envíos section so the opt-in toggle knows whether to offer
  // itself at all. Cosmetic only; the backend (correosGate) is the real gate.
  const platformCorreosEnabled = section === 'envios'
    ? await isEnabled('shipping.correos_enabled')
    : false

  // Own-shop premium presentation (epic 07, Sprint 1) — the hero/featured
  // section's listing picker (Diseño only) reuses the same cached
  // `getShopListings()` the public storefront reads, so a pinned id that's
  // since been unpublished simply isn't offered/kept (no dangling reference).
  const ownListings = section === 'diseno' ? await getShopListings(shopData.slug) : []

  const meta = shop.metadata as Record<string, unknown> | null
  const settings = (meta?.settings ?? {}) as Record<string, unknown>
  // Typed view of the settings tree for the extracted sections (each reads only its slice).
  const st = settings as SettingsTree
  const stripeSettings = settings.stripe as { account_id?: string; charges_enabled?: boolean; onboarding_complete?: boolean } | undefined
  const calcomSettings = settings.calcom as { connected?: boolean; username?: string; event_type_title?: string; booking_url?: string } | undefined
  const mpSettings = settings.mercadopago as { connected?: boolean; enabled?: boolean; live_mode?: boolean } | undefined
  // Each extracted section receives only the curated slice it owns (never the raw
  // metadata tree), so secrets — MercadoPago tokens + the hashed MCP agent token —
  // never reach the client. agentTokenSet exposes only the boolean presence.
  const agentTokenSet = !!(meta?.ucp_agent_token_hash)
  const shopRow = shop as unknown as { calcom_api_key: string | null }

  const pageTitle = sectionTitle(section)

  // Each extracted section receives only the slice of the settings tree it owns.
  function renderExtracted() {
    switch (section) {
      case 'politicas':
        return <Devoluciones initial={(st.returns_policy ?? null) as ReturnsPolicySettings | null} />
      case 'paginas':
        return <Paginas
          initial={{ about: st.about ?? null, faq: st.faq ?? null }}
          returnsConfigured={!!st.returns_policy?.window}
        />
      case 'perfil':
        return <Perfil initial={{
          name: shopData.name,
          description: (shopData as unknown as { description: string | null }).description ?? '',
          location: (shopData as unknown as { location: string | null }).location,
        }} />
      case 'diseno':
        return <Diseno initial={{
          name: shopData.name,
          logo_url: (shopData as unknown as { logo_url: string | null }).logo_url ?? null,
          theme: st.theme ?? null,
          preset: st.preset ?? null,
          escrow_mode: st.checkout?.escrow_mode ?? null,
          show_phone: st.checkout?.show_phone ?? null,
          phone: st.checkout?.phone ?? null,
          whatsapp_cta: st.checkout?.whatsapp_cta ?? null,
          local_pickup: st.shipping?.local_pickup ?? null,
          announcement: st.announcement ?? null,
          hero: st.hero ?? null,
          theme_preset: st.theme_preset ?? null,
          listings: ownListings.map(l => ({
            id: l.id,
            title: l.title,
            imageUrl: l.images?.[0]?.url ?? null,
          })),
        }} />
      case 'negociacion':
        return <Negociacion initial={(st.offers ?? null) as OffersSettings | null} />
      case 'envios':
        return <Envios market={market} initial={{
          checkout: st.checkout
            ? { show_phone: st.checkout.show_phone, phone: st.checkout.phone, whatsapp_cta: st.checkout.whatsapp_cta, show_email: st.checkout.show_email }
            : null,
          whatsapp: st.theme?.social?.whatsapp ?? null,
          shipping: st.shipping ?? null,
          scheduling_links: st.scheduling?.links ?? [],
          platform_envia_enabled: platformEnviaEnabled,
          granted_envia_enabled: grantedEnviaEnabled,
          platform_correos_enabled: platformCorreosEnabled,
        }} />
      case 'citas':
        return <Citas initial={{
          scheduling_links: st.scheduling?.links ?? [],
          calcom_connected: !!(shopRow.calcom_api_key && calcomSettings?.connected),
          calcom_username: calcomSettings?.username ?? null,
          calcom_event_type_title: calcomSettings?.event_type_title ?? null,
          calcom_booking_url: calcomSettings?.booking_url ?? null,
        }} />
      case 'pedidos':
        return <Pedidos initial={(st.orders ?? null) as OrdersSettings | null} />
      case 'notificaciones':
        return <Notificaciones initial={(st.notifications ?? null) as NotificationsSettings | null} />
      case 'pagos':
        return <Pagos
          market={market}
          stripeError={stripeError}
          mpError={mpError}
          initial={{
            stripe: stripeSettings,
            mercadopago: { connected: !!mpSettings?.connected, enabled: mpSettings?.enabled !== false, live_mode: mpSettings?.live_mode },
            checkout: (st.checkout ?? null) as PagosInitial['checkout'],
            local_pickup: st.shipping?.local_pickup,
          }}
        />
      case 'apoyo':
        return <Apoyo initial={{
          support: st.support ?? null,
          accent: st.theme?.accent_color ?? null,
        }} />
      case 'agentes':
        return <Agentes initial={{
          ucp_webhook_url: (shopData as unknown as { ucp_webhook_url: string | null }).ucp_webhook_url ?? null,
          ucp_webhook_secret: (shopData as unknown as { ucp_webhook_secret: string | null }).ucp_webhook_secret ?? null,
          agent_token_set: agentTokenSet,
          // Only a US shop has the choice; Mexico's shops stay readable as they are today.
          ai_access: market === 'us' ? { assistants: assistantsMayRead('us', shopData) } : null,
        }} />
      default:
        return null
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      {/* Back nav */}
      <div style={{ marginBottom: 20 }}>
        <SellerBreadcrumb extra={pageTitle ? [{ label: pageTitle, href: null }] : undefined} />
        <h1 style={{ fontWeight: 700, fontSize: 22, marginTop: 8 }}>{pageTitle}</h1>
      </div>

      {/* Every section renders from its own code-split component. */}
      {renderExtracted()}
    </div>
  )
}
