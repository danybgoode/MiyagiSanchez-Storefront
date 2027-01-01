import 'server-only'
import { redirect } from 'next/navigation'
import { auth } from '@clerk/nextjs/server'
import { myEstate } from '@/lib/estate/owner'
import type { EstateSite } from '@/lib/estate/store'
import type { Lang } from '@/lib/estate/catalog'
import { getLanguagePreference } from '@/lib/site-language-server'

/** Every page of the agency's panel starts here. Somebody without an agency is offered to open one. */
export async function requireEstate(path = ''): Promise<{ site: EstateSite; lang: Lang }> {
  const { userId } = await auth()
  if (!userId) redirect(`/sign-in?redirect_url=${encodeURIComponent(`/shop/manage/inmobiliaria${path}`)}`)
  const site = await myEstate()
  if (!site) redirect('/sell/inmobiliaria')
  return { site, lang: (await getLanguagePreference()) === 'en' ? 'en' : 'es' }
}
