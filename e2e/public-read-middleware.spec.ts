import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const middleware = fs.readFileSync(path.join(ROOT, 'middleware.ts'), 'utf8')

test.describe('public read middleware boundary · D7/D9/D10/D11', () => {
  test('direct internal paths fail no-store before host classification', () => {
    const guard = middleware.indexOf('if (isInternalPublicPath(req.nextUrl.pathname))')
    const host = middleware.indexOf("const hostname = req.headers.get('host')")
    expect(guard).toBeGreaterThan(0)
    expect(guard).toBeLessThan(host)
    expect(middleware.slice(guard, host)).toContain("'Cache-Control': 'private, no-store, max-age=0'")
  })

  test('all three admitted channels import the locked eligibility rule before rewrite', () => {
    expect(middleware).toContain('subdomainPublicReadCandidate(req.nextUrl.pathname, req.nextUrl.search)')
    expect(middleware).toContain('embedPublicReadCandidate(req.nextUrl.pathname, req.nextUrl.search)')
    expect(middleware).toContain('marketplacePublicReadCandidate(req.nextUrl.pathname, req.nextUrl.search)')
    expect(middleware.match(/await publicReadEligibility\(/g)?.length).toBe(4)
    expect(middleware.match(/url\.pathname = publicReadPath\(/g)?.length).toBe(4)
  })

  test('custom domains exit before marketplace public-read classification', () => {
    const custom = middleware.indexOf('if (!isPlatformHost(hostname))')
    const marketplace = middleware.indexOf('const publicCandidate = marketplacePublicReadCandidate')
    expect(custom).toBeGreaterThan(0)
    expect(custom).toBeLessThan(marketplace)
  })

  test('one middleware invocation reuses one lazy Supabase client', () => {
    expect(middleware.match(/createClient\(process\.env\.SUPABASE_URL!/g)?.length).toBe(1)
    expect(middleware.match(/const supabase = getRequestDb\(\)/g)?.length).toBe(7)
  })
})

test.describe('unclaimed shop pages do not queue database trips', () => {
  const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8')

  test('an unclaimed shop is turned away from the shared copy before any database read', () => {
    const body = read('lib/public-read.ts').split('export async function publicReadEligibility')[1].split('\n}\n')[0]
    const claim = body.indexOf('isShopClaimed(shop)')
    const privacy = body.indexOf('await isShopPreviewPrivateForShop(shop)')
    expect(claim).toBeGreaterThan(-1)
    expect(privacy).toBeGreaterThan(claim)
  })

  test('the shop page checks privacy beside its reads, and before it uses or redirects on any of them', () => {
    const page = read('app/(shell)/s/[slug]/ShopRenderer.tsx').split('export async function ShopPage')[1]
    const together = page.indexOf('const [previewPrivate, listingRead, allCollections, wall] = await Promise.all([')
    const guard = page.indexOf('if (previewPrivate) notFound()')
    expect(together).toBeGreaterThan(-1)
    expect(guard).toBeGreaterThan(together)
    expect(page.indexOf('await getActiveCustomDomain(shop.slug)')).toBeGreaterThan(guard)
    expect(page.indexOf('listingRead.complete')).toBeGreaterThan(guard)
  })
})
