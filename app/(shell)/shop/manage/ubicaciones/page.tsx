import { redirect } from 'next/navigation'
import { auth } from '@clerk/nextjs/server'
import { proxyAsSeller } from '@/lib/seller-proxy'
import type { StockLocation } from '@/lib/stock-locations'
import LocationsClient from './LocationsClient'

export const metadata = { title: 'Ubicaciones — Mi tienda' }

export default async function LocationsPage() {
  const { userId } = await auth()
  if (!userId) redirect('/sign-in')
  const res = await proxyAsSeller('locations')
  // null = could not read them, which the screen says; never shown as "you have none".
  const locations = res.ok ? ((await res.json()) as { locations?: StockLocation[] }).locations ?? null : null
  return <LocationsClient initial={locations} />
}
