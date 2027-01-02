import { businessTypeMetadata, renderBusinessTypePage } from '../_components/business-type-route'
import AgencyLanding from './_components/AgencyLanding'

export const metadata = businessTypeMetadata('inmuebles')

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** An agency is not a shop: same address, metadata and words as its sister pages, its own drawn page. */
export default function Page({ searchParams }: PageProps) {
  return renderBusinessTypePage('inmuebles', searchParams, AgencyLanding)
}
