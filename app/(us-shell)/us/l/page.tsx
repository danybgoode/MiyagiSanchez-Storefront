import type { SearchParams } from '@/lib/types'
import { ListingsPage } from '@/app/(shell)/l/page'
import { marketCatalogMetadata } from '@/lib/market-seo'

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return marketCatalogMetadata('us', await searchParams)
}

export default function UnitedStatesListingsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return ListingsPage({ searchParams, market: 'us', marketBasePath: '/us' })
}
