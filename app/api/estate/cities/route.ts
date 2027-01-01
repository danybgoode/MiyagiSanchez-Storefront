import { NextRequest, NextResponse } from 'next/server'
import { STATE_NAMES, citiesOf } from '@/lib/estate/cities'

/** GET /api/estate/cities?state=Jalisco — a public list of places, the same for everyone. */
export function GET(req: NextRequest) {
  const state = req.nextUrl.searchParams.get('state')
  return NextResponse.json(state ? { cities: citiesOf(state) } : { states: STATE_NAMES }, { headers: { 'cache-control': 'public, max-age=86400' } })
}
