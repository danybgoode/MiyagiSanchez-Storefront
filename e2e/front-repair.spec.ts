import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createImageQueue } from '../lib/image-queue'
import { PHOTO_HOST, photoAttrs, thumbSrc } from '../lib/photo'
import { resolveImageVariant } from '../lib/image-variant'
import { isQualifying, onMexicoHome, MAX_AGE_DAYS } from '../lib/home-curation'
import type { Listing } from '../lib/types'

const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

test('image queue: never more than the limit at once, and every job finishes', async () => {
  const run = createImageQueue<number>(2)
  let now = 0
  let peak = 0
  const results = await Promise.all(Array.from({ length: 9 }, (_, i) => run(`k${i}`, async () => {
    peak = Math.max(peak, ++now)
    await settle()
    now--
    return i
  })))
  expect(peak).toBe(2)
  expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
})

test('image queue: identical requests share one job, and a failure frees its slot', async () => {
  const run = createImageQueue<number>(1)
  let calls = 0
  const same = () => run('same', async () => { calls++; await settle(); return 7 })
  expect(await Promise.all([same(), same(), same()])).toEqual([7, 7, 7])
  expect(calls).toBe(1)
  await expect(run('bad', async () => { throw new Error('no') })).rejects.toThrow('no')
  expect(await run('after', async () => 1)).toBe(1)
})

test('photos: every size asked for is one the resizer accepts; other hosts load directly', () => {
  const url = `https://${PHOTO_HOST}/listing-images/a/1.webp`
  const attrs = photoAttrs(url, '100vw')
  const urls = [attrs.src, thumbSrc(url), thumbSrc(url, 384), ...attrs.srcSet!.split(', ').map((s) => s.split(' ')[0])]
  for (const u of urls) {
    const query = u.split('?')[1]
    expect(resolveImageVariant(new URLSearchParams(query), query).ok, u).toBe(true)
  }
  for (const other of ['https://cdn.shopify.com/a.jpg', `https://${PHOTO_HOST}/a%20b.jpg`, '/favicon.svg']) {
    expect(photoAttrs(other, '100vw')).toEqual({ src: other })
    expect(thumbSrc(other)).toBe(other)
  }
})

const listing = (over: Partial<Listing>): Listing => ({
  id: 'l', status: 'active', price_cents: 100, images: [{ url: 'https://x/a.jpg' }],
  created_at: new Date(0).toISOString(), shop: { clerk_user_id: 'user_1' }, ...over,
} as unknown as Listing)

test('Mexico home: only claimed shops with a photo, and a claimed product does not expire', () => {
  const unclaimed = { clerk_user_id: null } as unknown as Listing['shop']
  expect(onMexicoHome(listing({}))).toBe(true)
  expect(onMexicoHome(listing({ images: [] }))).toBe(false)
  expect(onMexicoHome(listing({ shop: unclaimed }))).toBe(false)
  const later = (MAX_AGE_DAYS + 30) * 86_400_000
  expect(isQualifying(listing({}), later)).toBe(true)
  expect(isQualifying(listing({ shop: unclaimed }), later)).toBe(false)
})

test('a product without a price opens on its shop; one whose price cannot be read still does not', () => {
  const source = readFileSync('app/(shell)/l/[id]/ListingRenderer.tsx', 'utf8')
  expect(source).toContain('if (channelSlug && !priceGrid && listing.price_cents != null) notFound()')
})
