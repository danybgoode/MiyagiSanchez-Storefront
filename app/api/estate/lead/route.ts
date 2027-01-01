import { NextRequest, NextResponse } from 'next/server'
import { getClientIp } from '@/lib/ratelimit'
import { receiveLead } from '@/lib/estate/lead'
import { leadDeps } from '@/lib/estate/inbox'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST /api/estate/lead — a buyer asks for information on an agency's site. Public; nothing about the agency comes back. */
export async function POST(req: NextRequest) {
  const text = await req.text()
  if (text.length > 20_000) return NextResponse.json({ ok: false }, { status: 413 })
  let body: unknown
  try { body = JSON.parse(text) } catch { body = null }
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
  const slug = typeof b.site === 'string' && /^[a-z0-9-]{1,80}$/.test(b.site) ? b.site : ''
  if (!slug) return NextResponse.json({ ok: false }, { status: 400 })
  const r = await receiveLead(slug, b, leadDeps(getClientIp(req), slug))
  return NextResponse.json({ ok: r.status === 200, ...(r.field ? { field: r.field } : {}) }, { status: r.status })
}
