import { NextRequest, NextResponse } from 'next/server'
import { myEstate } from '@/lib/estate/owner'
import { findProperty } from '@/lib/estate/store'
import { receivePhoto } from '@/lib/estate/photo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST one image (the raw file) to one of the signed-in agency's properties. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ property: string }> }) {
  const site = await myEstate()
  const row = site && (await findProperty(site, (await params).property))
  if (!site || !row) return NextResponse.json({ ok: false, error: 'No encontré esa propiedad.' }, { status: site ? 404 : 401 })
  const r = await receivePhoto(site, row, req)
  return NextResponse.json(r.body, { status: r.status })
}
