import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { briefMemory } from '../lib/brief-memory'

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
    expect(middleware.match(/await eligibleShopSlug\(/g)?.length).toBe(4)
    const gate = fs.readFileSync(path.join(ROOT, 'lib/public-read.ts'), 'utf8').split('export function eligibleShopSlug')[1]
    expect(gate).toContain('(await publicReadEligibility(shop)).eligible ? shop.slug : null')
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
    expect(middleware.match(/const supabase = getRequestDb\(\)/g)?.length).toBe(5)
    expect(middleware.match(/await getRequestDb\(\)/g)?.length).toBe(3)
  })

  test('only a yes is remembered, and only briefly', async () => {
    let clock = 0, asked = 0
    const memory = briefMemory<string>({ ms: 20_000, max: 2, now: () => clock })
    const answer = (value: string | null) => async () => { asked++; return value }
    expect(await memory('a', answer(null))).toBeNull()
    expect(await memory('a', answer('shop'))).toBe('shop')
    expect(asked).toBe(2)
    expect(await memory('a', answer(null))).toBe('shop')
    expect(asked).toBe(2)
    clock = 20_001
    expect(await memory('a', answer(null))).toBeNull()
    await expect(memory('b', async () => { throw new Error('database down') })).rejects.toThrow('database down')
    expect(await memory('b', answer('other'))).toBe('other')
    await memory('c', answer('c')); await memory('d', answer('d'))
    expect(await memory('b', answer(null))).toBeNull()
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
