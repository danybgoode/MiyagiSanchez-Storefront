import { NextRequest, NextResponse } from 'next/server'
import { OPERATIONS, isOperation } from '@/lib/estate/operations'
import { myEstate } from '@/lib/estate/owner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST /api/estate/panel { action, … } — every button of the agency's panel. The agency comes from the session, never from the body. */
export async function POST(req: NextRequest) {
  const site = await myEstate().catch(() => undefined)
  if (site === undefined) return NextResponse.json({ ok: false, error: 'No pudimos leer tu inmobiliaria. Intenta de nuevo.' }, { status: 503 })
  if (!site) return NextResponse.json({ ok: false, error: 'Inicia sesión con la cuenta de la inmobiliaria.' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || !isOperation(body.action)) return NextResponse.json({ ok: false, error: 'No reconocimos esa acción.' }, { status: 400 })
  try {
    const result = await OPERATIONS[body.action](site, body)
    return NextResponse.json(result, { status: result.ok ? 200 : 422 })
  } catch (error) {
    console.error('[estate] panel', body.action, error)
    return NextResponse.json({ ok: false, error: 'No se pudo guardar. Intenta de nuevo.' }, { status: 503 })
  }
}
