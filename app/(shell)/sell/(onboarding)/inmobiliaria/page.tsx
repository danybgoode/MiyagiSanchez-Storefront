import { redirect } from 'next/navigation'
import { currentUser } from '@clerk/nextjs/server'
import { myEstate } from '@/lib/estate/owner'
import OpenEstate from './OpenEstate'

export const metadata = { title: { absolute: 'Abre tu inmobiliaria — Miyagi Sánchez' }, robots: { index: false, follow: true } }
export const dynamic = 'force-dynamic'

/** Opening a real estate agency (epic real-estate-agency S5): five answers and the site is up. */
export default async function OpenEstatePage() {
  const user = await currentUser()
  if (!user) redirect(`/sign-in?redirect_url=${encodeURIComponent('/sell/inmobiliaria')}`)
  if (await myEstate()) redirect('/shop/manage/inmobiliaria')
  return <OpenEstate agent={[user.firstName, user.lastName].filter(Boolean).join(' ')} />
}
