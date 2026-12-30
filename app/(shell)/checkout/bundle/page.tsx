import { BuyerCopyText } from '@/app/components/BuyerPresentationContext'
import { Suspense } from 'react'
import { auth } from '@clerk/nextjs/server'
import BundleCheckoutClient from './BundleCheckoutClient'

export default async function BundleCheckoutPage() {
  const { userId } = await auth()
  return (
    <Suspense fallback={<main className="max-w-[640px] mx-auto px-4 py-8"><BuyerCopyText copyKey="checkout.bundle.page.339c45f3" /></main>}>
      <BundleCheckoutClient isGuest={!userId} />
    </Suspense>
  )
}
