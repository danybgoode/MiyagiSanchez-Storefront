import { NextRequest, NextResponse } from 'next/server'
import { openEstate } from '@/lib/estate/open'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST /api/estate/open — the signed-in person opens their real estate agency. */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const r = await openEstate(body ?? {}).catch((e) => { console.error('[estate] open', e); return { ok: false, status: 503, error: 'No se pudo abrir. Intenta de nuevo.' } as const })
  return NextResponse.json(r, { status: r.ok ? 200 : r.status })
}
