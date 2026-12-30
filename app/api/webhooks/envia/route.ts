/**
 * POST /api/webhooks/envia
 *
 * Receives tracking status updates from Envia.com.
 * Set the webhook URL in the Envia dashboard → Developer → Webhooks.
 *
 * Signature verification: Envia sends an HMAC-SHA256 signature in the
 * `X-Webhook-Signature` header using ENVIA_WEBHOOK_SECRET.
 */
import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'

const MEDUSA_BASE            = process.env.MEDUSA_STORE_URL ?? 'http://localhost:9000'
const MEDUSA_PUB_KEY         = process.env.MEDUSA_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? ''
const MEDUSA_INTERNAL_SECRET = process.env.MEDUSA_INTERNAL_SECRET ?? ''

function safeCompare(left: string, right: string) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer)
}

function verifySignature(req: NextRequest, rawBody: string, secret: string) {
  const signature = req.headers.get('x-webhook-signature') ?? ''
  const timestamp = req.headers.get('x-webhook-timestamp') ?? ''
  const event = req.headers.get('x-webhook-event') ?? ''

  if (signature && timestamp && event) {
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}.${event}.${rawBody}`)
      .digest('hex')
    return signature
      .split(',')
      .some(part => safeCompare(part.trim(), `v1=${expected}`))
  }

  const legacySignature = req.headers.get('x-envia-signature') ?? ''
  if (legacySignature) {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
    return safeCompare(legacySignature, expected)
  }

  return false
}

function stringValue(value: unknown) {
  if (value == null) return undefined
  return String(value)
}

function normalizedStatus(status: string) {
  return status.trim().toLowerCase().replace(/[\s-]+/g, '_')
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text()

  const authToken = process.env.ENVIA_WEBHOOK_AUTH_TOKEN
  let hasValidAuthorization = false
  if (authToken) {
    const authorization = req.headers.get('authorization') ?? ''
    if (!safeCompare(authorization, `Bearer ${authToken}`)) {
      console.error('[envia-webhook] invalid authorization')
      return NextResponse.json({ error: 'Invalid authorization' }, { status: 401 })
    }
    hasValidAuthorization = true
  }

  // ── Signature verification ────────────────────────────────────────────────
  const secret = process.env.ENVIA_WEBHOOK_SECRET
  if (secret) {
    const hasSignatureHeaders = !!req.headers.get('x-webhook-signature')
    if (hasSignatureHeaders && !verifySignature(req, rawBody, secret)) {
      console.error('[envia-webhook] invalid signature')
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }
    if (!hasSignatureHeaders && !hasValidAuthorization) {
      console.error('[envia-webhook] missing signature')
      return NextResponse.json({ error: 'Missing signature' }, { status: 401 })
    }
  }

  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const eventData = (payload.data && typeof payload.data === 'object'
    ? payload.data
    : payload) as Record<string, unknown>

  const enviaShipmentId = stringValue(eventData.shipment_id ?? eventData.shipmentId)
  const enviaStatus     = stringValue(eventData.status)
  const normalizedEnviaStatus = enviaStatus ? normalizedStatus(enviaStatus) : undefined
  const trackingNumber  = stringValue(eventData.tracking_number ?? eventData.trackingNumber)
  // Envia echoes back the reference we set at label creation (our orderId for Medusa orders)
  const reference       = stringValue(eventData.reference ?? eventData.externalReference)

  if ((!enviaShipmentId && !trackingNumber) || !normalizedEnviaStatus) {
    return NextResponse.json({ received: true }) // unknown event shape — ignore
  }

  // ── Medusa order path ─────────────────────────────────────────────────────
  // If the reference is a Medusa order ID, route to the backend tracking-update
  // endpoint.
  const medusaOrderId = reference?.startsWith('order_') ? reference : null
  if (medusaOrderId) {
    fetch(`${MEDUSA_BASE}/store/envia/tracking-update`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-publishable-api-key': MEDUSA_PUB_KEY,
        ...(MEDUSA_INTERNAL_SECRET ? { 'x-internal-secret': MEDUSA_INTERNAL_SECRET } : {}),
      },
      body: JSON.stringify({
        orderId: medusaOrderId,
        enviaStatus: normalizedEnviaStatus,
        trackingNumber,
        enviaShipmentId,
      }),
    }).then(r => {
      if (!r.ok) r.json().then(d => console.error('[envia-webhook] Medusa update failed:', d)).catch(() => {})
      else console.log(`[envia-webhook] Medusa ${medusaOrderId} → ${normalizedEnviaStatus}`)
    }).catch(e => console.error('[envia-webhook] Medusa backend unreachable:', e))
  }

  return NextResponse.json({ received: true })
}
