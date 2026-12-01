import { NextRequest } from 'next/server'
import { getClientIp } from '@/lib/ratelimit'
import { handleTextIntake } from '@/lib/prompt-to-shop/intake-handler'
import { intakeDeps } from '@/lib/prompt-to-shop/intake-server'
import { intakeDevice, intakeShopOwner, intakeResponse } from '@/lib/prompt-to-shop/intake-route'
import { readCappedBody } from '@/lib/prompt-to-shop/intake'

/**
 * POST /api/p2s/intake/text — one sentence → one listing, for `/puesto` (epic puesto-tier v3).
 * JSON `{ text, turnstile_token, locale, market_hint }`. The same Turnstile, burst limit, one-try-per-device and daily
 * budget as the photo intake (it IS one of those tries), and the prohibited-goods screen on the sentence and on the
 * listing. The order and every refusal live in `handleTextIntake`.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const device = intakeDevice(req)
  // A sentence is at most 500 characters; read at most 16 KB, counting as it streams (the link intake's cap).
  const raw = await readCappedBody(req.body, req.headers.get('content-length'), 16 * 1024).catch(() => null)
  let body: Record<string, unknown> | null = null
  try { body = raw ? (JSON.parse(new TextDecoder().decode(raw)) as Record<string, unknown>) : null } catch { body = null }
  const outcome = await handleTextIntake(
    { text: body?.text, locale: body?.locale, marketHint: body?.market_hint, turnstileToken: body?.turnstile_token, deviceId: device.deviceId, userId: await intakeShopOwner() },
    intakeDeps(getClientIp(req)),
  )
  return intakeResponse(outcome, device)
}
