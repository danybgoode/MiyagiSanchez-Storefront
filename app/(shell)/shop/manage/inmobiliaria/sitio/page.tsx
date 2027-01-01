import SellerPageHeader from '@/components/seller/SellerPageHeader'
import { originOf } from '@/lib/estate/store'
import { requireEstate } from '../_components/server'
import { AccountLinks } from '../_components/EstateNav'
import SiteForm from './SiteForm'

export const metadata = { title: { absolute: 'Mi sitio — Tu inmobiliaria' } }
export const dynamic = 'force-dynamic'

export default async function SitePage() {
  const { site } = await requireEstate('/sitio'), url = originOf(site)
  return (
    <div className="grid max-w-3xl gap-5">
      <SellerPageHeader className="!mb-0" title="Mi sitio" meta={<a href={url} target="_blank" rel="noopener noreferrer" className="text-sm break-all">{url.replace('https://', '')}</a>} />
      <SiteForm settings={site.settings} />
      <AccountLinks siteUrl={url} />
    </div>
  )
}
