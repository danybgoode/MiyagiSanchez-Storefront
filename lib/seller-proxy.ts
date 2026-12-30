import 'server-only'
import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { revalidateTag } from 'next/cache'
import { activeShopHeader } from '@/lib/active-shop'

const MEDUSA_BASE = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const PUB_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''

/**
 * Pass a signed-in seller's request to the backend, for the shop they are working in, and hand back its answer.
 * A refusal always carries `error`, the key the panel reads. A write refreshes the pages that show stock.
 */
export async function proxyAsSeller(path: string, req?: Request): Promise<NextResponse> {
  const { userId, getToken } = await auth()
  const jwt = userId ? await getToken() : null
  if (!jwt) return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })

  let body: string | undefined
  if (req && req.method !== 'GET') {
    const parsed = await req.json().catch(() => undefined)
    if (parsed === undefined) return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 })
    body = JSON.stringify(parsed)
  }
  try {
    const res = await fetch(`${MEDUSA_BASE}/store/sellers/me/${path}`, {
      method: req?.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-publishable-api-key': PUB_KEY,
        Authorization: `Bearer ${jwt}`,
        ...(await activeShopHeader()),
      },
      body,
      cache: 'no-store',
    })
    const data = await res.json().catch(() => ({})) as { message?: string }
    if (!res.ok) return NextResponse.json({ error: data.message ?? 'No se pudo guardar. Intenta de nuevo.' }, { status: res.status })
    if (body !== undefined) {
      revalidateTag('listings', 'default')
      revalidateTag('shops', 'default')
    }
    return NextResponse.json(data, { status: res.status })
  } catch (e) {
    console.error('[seller-proxy] backend unreachable', path, e)
    return NextResponse.json({ error: 'No se pudo conectar. Intenta de nuevo.' }, { status: 502 })
  }
}
