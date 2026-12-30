import { redirect } from 'next/navigation'
import { auth } from '@clerk/nextjs/server'
import AccountOrdersClient from './AccountOrdersClient'

export const metadata = { title: 'Mis compras — Miyagi Sánchez' }

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

type Orders = Parameters<typeof AccountOrdersClient>[0]['orders']

export default async function AccountOrdersPage() {
  const { userId, getToken } = await auth()
  const clerkJwt = userId ? await getToken() : null
  if (!clerkJwt) redirect('/sign-in')

  const res = await fetch(`${MEDUSA_BASE}/store/buyer/me/orders`, {
    headers: { 'x-publishable-api-key': MEDUSA_PUB_KEY, Authorization: `Bearer ${clerkJwt}` },
    cache: 'no-store',
  })
  // An unreadable list is not an empty one: let the error page offer a retry instead of saying "no purchases".
  if (!res.ok && res.status !== 404) throw new Error(`buyer orders unavailable (${res.status})`)
  const { orders = [] } = res.ok ? await res.json() as { orders?: Orders } : {}
  const newestFirst = [...orders].sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime())
  return <AccountOrdersClient orders={newestFirst} />
}
