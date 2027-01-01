import 'server-only'
/** The signed-in owner's agency: the shop they are working in now, if it is one. */
import { auth } from '@clerk/nextjs/server'
import { ownShop } from '@/lib/active-shop'
import { siteByShop, type EstateSite } from './store'

export async function myEstate(): Promise<EstateSite | null> {
  const { userId } = await auth()
  if (!userId) return null
  const mine = await ownShop(userId)
  return mine.id ? siteByShop(mine.id) : null
}
