import { proxyAsSeller } from '@/lib/seller-proxy'

// The shop's own stock locations: list them, add one.
export const GET = () => proxyAsSeller('locations')
export const POST = (req: Request) => proxyAsSeller('locations', req)
