'use client'

import { BuyerCopyText } from '@/app/components/BuyerPresentationContext'
import { useState } from 'react'
import { useAuth, useUser } from '@clerk/nextjs'
import { startCheckout } from '@/lib/cart-client'
import { checkoutHopHref } from '@/lib/checkout-hop'

interface BuyButtonProps {
  listingId: string
  price: string
  isDigital?: boolean
  sellerHasStripe: boolean
  isSignedIn: boolean
  buyerEmail?: string
  /** Accepted offer override in centavos (optional) */
  offerAmountCents?: number
  /** Supabase offer ID for webhook reconciliation (optional) */
  offerId?: string
  /** Tenant custom domain when rendered on an own-channel storefront (else null). */
  customDomain?: string | null
}

export default function BuyButton({
  listingId,
  price,
  isDigital,
  sellerHasStripe,
  isSignedIn,
  buyerEmail,
  offerAmountCents,
  offerId,
  customDomain,
}: BuyButtonProps) {
  const { getToken } = useAuth()
  const { user } = useUser()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!sellerHasStripe) {
    return (
      <p className="text-xs text-[var(--fg-muted)] text-center py-2">
        <BuyerCopyText copyKey="components.BuyButton.1911d825" /></p>
    )
  }

  if (!isSignedIn) {
    // Without an account the checkout page asks for the email the file is sent to.
    return (
      <a
        href={checkoutHopHref(`/checkout?listingId=${listingId}`, customDomain ?? null)}
        className="flex items-center justify-center gap-2 w-full font-semibold py-3 rounded-xl text-sm no-underline transition-colors"
        style={{ background: 'var(--fg)', color: 'var(--fg-inverse)' }}
      >
        {isDigital ? <BuyerCopyText copyKey="components.BuyButton.00b6bbc3" /> : <BuyerCopyText copyKey="components.BuyButton.df3233ef" />} — {price}</a>
    )
  }

  async function handleBuy() {
    setLoading(true)
    setError(null)
    try {
      const clerkJwt = (await getToken()) ?? undefined
      const { redirect_url } = await startCheckout({
        productId: listingId,
        provider: 'stripe',
        buyerEmail: buyerEmail ?? user?.primaryEmailAddress?.emailAddress,
        buyerFirstName: user?.firstName ?? undefined,
        buyerLastName: user?.lastName ?? undefined,
        offerAmountCents,
        offerId,
        clerkJwt,
      })
      if (redirect_url) window.location.href = redirect_url
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar el pago.'
      // Surface seller-not-connected error in friendlier Spanish
      if (msg.includes('SELLER_NOT_CONNECTED') || msg.includes('activado los pagos')) {
        setError('Este vendedor aún no ha activado pagos en línea. Contáctalo directamente.')
      } else {
        setError(msg)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleBuy}
        disabled={loading}
        className="flex items-center justify-center gap-2 w-full font-semibold py-3 rounded-xl text-sm disabled:opacity-60 transition-colors"
        style={{ background: 'var(--fg)', color: 'var(--fg-inverse)' }}
      >
        {loading ? (
          <span className="animate-spin inline-block">⟳</span>
        ) : (
          <>{isDigital ? <BuyerCopyText copyKey="components.BuyButton.00b6bbc3" /> : <BuyerCopyText copyKey="components.BuyButton.df3233ef" />} — {price}</>
        )}
      </button>
      {error && <p className="text-[var(--danger)] text-xs mt-2 text-center"><i className="iconoir-warning-triangle" aria-hidden /> {error}</p>}
      <p className="text-xs text-center text-[var(--fg-muted)] mt-1.5">
        <BuyerCopyText copyKey="components.BuyButton.2227a53f" /></p>
    </div>
  )
}
