import { proxyAsSeller } from '@/lib/seller-proxy'

// Change a location's name or address.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return proxyAsSeller(`locations/${encodeURIComponent((await params).id)}`, req)
}
