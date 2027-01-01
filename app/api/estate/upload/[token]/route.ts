import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit, getClientIp } from '@/lib/ratelimit'
import { propertyByPhotoLink } from '@/lib/estate/store'
import { receivePhoto } from '@/lib/estate/photo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST one image with the link Claude gave her (D15). The link opens one property, for 24 hours, and can only add photos. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (!(await checkRateLimit('estate_photo', getClientIp(req))).allowed) return NextResponse.json({ ok: false, error: 'Son muchas fotos seguidas. Espera un poco.' }, { status: 429 })
  const row = await propertyByPhotoLink((await params).token)
  if (!row) return NextResponse.json({ ok: false, error: 'Este enlace ya venció. Pide uno nuevo.' }, { status: 404 })
  const r = await receivePhoto({ id: row.site_id }, row, req)
  return NextResponse.json(r.body, { status: r.status })
}
