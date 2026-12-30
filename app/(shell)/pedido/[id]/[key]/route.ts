import { isOrderId, orderKeyCookie } from '@/lib/order-link'

/** The private link from the email or the thank-you page: keep the key on this device, then show a clean address. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; key: string }> }) {
  const { id, key } = await params
  const valid = isOrderId(id) && /^[A-Za-z0-9_-]{43}$/.test(key)
  // Relative on purpose: behind the proxy the request's own origin is not the public one, and this also runs on shops' own domains.
  const headers = new Headers({ Location: valid ? `/pedido/${id}` : '/', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
  if (valid) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
    headers.set('Set-Cookie', `${orderKeyCookie(id)}=${key}; Path=/; Max-Age=${60 * 60 * 24 * 90}; HttpOnly; SameSite=Lax${secure}`)
  }
  return new Response(null, { status: 303, headers })
}
