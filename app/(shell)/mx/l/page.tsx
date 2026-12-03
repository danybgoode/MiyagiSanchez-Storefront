import type { SearchParams } from '@/lib/types'
import { ListingsPage } from '../../l/page'
import { marketCatalogMetadata } from '@/lib/market-seo'

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return marketCatalogMetadata('mx', await searchParams)
}

export default function MexicoListingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  return ListingsPage({ searchParams, market: 'mx', marketBasePath: '/mx' })
}
