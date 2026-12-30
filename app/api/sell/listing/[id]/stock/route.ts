import { proxyAsSeller } from '@/lib/seller-proxy'

type Context = { params: Promise<{ id: string }> }
const path = async ({ params }: Context) => `products/${encodeURIComponent((await params).id)}/stock`

// Units of each variant in each location; POST sets one count.
export const GET = async (_req: Request, ctx: Context) => proxyAsSeller(await path(ctx))
export const POST = async (req: Request, ctx: Context) => proxyAsSeller(await path(ctx), req)
