import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'

/** The signed-in visitor's own home rows. A thin pass-through: the backend is not reachable from a browser. */
export async function GET(req: NextRequest) {
  const { userId, getToken } = await auth()
  const token = userId ? await getToken() : null
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  try {
    const res = await fetch(`${process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'}/store/home/personalization`, {
      headers: { 'x-publishable-api-key': req.headers.get('x-publishable-api-key') ?? '', Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return NextResponse.json({ error: 'unavailable' }, { status: 502 })
    return NextResponse.json(await res.json(), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502 })
  }
}
