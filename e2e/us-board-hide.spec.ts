import { expect, test } from '@playwright/test'
import { hiddenFromUsBoard, withoutHiddenUsShops, UNCLAIMED_US_HIDDEN_FROM } from '../lib/us-board'

// us-board S1.6 / decision 4 — unclaimed imported US shops leave the board on 9 December, unless claimed first.

const BEFORE = UNCLAIMED_US_HIDDEN_FROM - 1
const AFTER = UNCLAIMED_US_HIDDEN_FROM + 1

test('an unclaimed US shop shows until 9 Dec and hides from then; a claimed one never hides', () => {
  expect(hiddenFromUsBoard('us', { clerk_user_id: null }, BEFORE)).toBe(false)
  expect(hiddenFromUsBoard('us', { clerk_user_id: null }, AFTER)).toBe(true)
  expect(hiddenFromUsBoard('us', { clerk_user_id: 'pending:abc' }, AFTER)).toBe(true)
  expect(hiddenFromUsBoard('us', { clerk_user_id: 'user_123' }, AFTER)).toBe(false)
})

test('Mexico is untouched, and a listing with no shop is not guessed at', () => {
  expect(hiddenFromUsBoard('mx', { clerk_user_id: null }, AFTER)).toBe(false)
  expect(hiddenFromUsBoard('us', null, AFTER)).toBe(false)
})

const onBoard = () => ({ clerk_user_id: 'user_1', metadata: { settings: { board_rule: { accepted_at: '2026-12-04T00:00:00.000Z' } } } })

test('the filter reports how many it removed so totals stay honest', () => {
  const r = withoutHiddenUsShops('us', [{ shop: { clerk_user_id: null } }, { shop: onBoard() }], AFTER)
  expect(r).toMatchObject({ removed: 1 })
  expect(r.listings).toHaveLength(1)
})

// Every PUBLIC reader of the marketplace catalog applies the rule: people, agents and the sitemap see one board.
import { readFileSync } from 'node:fs'
import { isResizableImage, resizableImageHosts } from '../lib/image-hosts'

test('each public catalog reader goes through the rule', () => {
  const uses = (file: string) => (readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').match(/(?:withoutHiddenUsShops|hiddenFromUsBoard|forAssistants|hiddenFromAssistants|offUsBoard)\(/g) ?? []).length
  expect(uses('lib/listings.ts')).toBe(4) // search (+ sitemap), recent, front-page pool, category counts
  expect(uses('app/api/ucp/catalog/route.ts')).toBe(1)
  expect(uses('app/api/ucp/catalog/[id]/route.ts')).toBe(2) // an assistant, and a maker's own widget
  expect(uses('app/api/ucp/mcp/route.ts')).toBe(4) // search, one listing, one shop, its mixed packs
})

test('only our own storage is resized; a photo anywhere else loads directly instead of breaking', () => {
  const hosts = resizableImageHosts({ R2_PUBLIC_URL: 'https://pub.r2.dev', NEXT_PUBLIC_SUPABASE_URL: 'not a url' })
  expect(isResizableImage('https://pub.r2.dev/a.jpg', hosts)).toBe(true)
  expect(isResizableImage('https://cdn.shopify.com/a.jpg', hosts)).toBe(false)
  expect(isResizableImage('http://pub.r2.dev/a.jpg', hosts)).toBe(false)
  expect(isResizableImage('/a.jpg', hosts)).toBe(false)
})

// us-board decision 5 — each US shop chooses whether AI assistants can read it, and it starts off.
import { assistantsMayRead, forAssistants, hiddenFromAssistants } from '../lib/us-board'

const withAi = (assistants: unknown) => ({ clerk_user_id: 'user_1', metadata: { settings: { ai_access: { assistants } } } })

test('a US shop is closed to AI assistants until it says exactly yes; Mexico is unchanged', () => {
  for (const shop of [null, {}, { metadata: null }, { metadata: { settings: null } }, withAi(false), withAi('true'), withAi(1)]) expect(assistantsMayRead('us', shop)).toBe(false)
  expect(assistantsMayRead('us', withAi(true))).toBe(true)
  expect(assistantsMayRead('mx', null)).toBe(true)
  expect(hiddenFromAssistants('us', { ...withAi(true), clerk_user_id: null }, AFTER)).toBe(true) // unclaimed stays hidden
  const accepted = { accepted_at: '2026-12-04T00:00:00.000Z' }
  const agent = (assistants: boolean, board_rule?: unknown) => ({ shop: { clerk_user_id: 'u', metadata: { settings: { ai_access: { assistants }, board_rule } } } })
  expect(forAssistants('us', [agent(true, accepted), agent(false, accepted), agent(true)], AFTER)).toMatchObject({ removed: 2 })
  // People still see the shop that keeps assistants out.
  expect(hiddenFromUsBoard('us', withAi(false), AFTER)).toBe(false)
})

test('the shop chat answers an agent only for a shop that opted in, and the switch exists only in the US', () => {
  expect(readFileSync(new URL('../app/api/ucp/mcp/route.ts', import.meta.url), 'utf8')).toContain('readShop: readChatShopForAssistants')
  expect(readFileSync(new URL('../lib/shop-chat/server.ts', import.meta.url), 'utf8')).toContain('if (forAssistant && !assistantsMayRead(')
  expect(readFileSync(new URL('../app/(shell)/shop/manage/settings/[section]/page.tsx', import.meta.url), 'utf8')).toContain("ai_access: market === 'us' ?")
})

// us-board S2.5 — the maker confirms the board's one rule once. One gate on the board, whatever way an item was published.
import { boardPage, boardRuleAcceptedAt, nextBoardRule, offUsBoard } from '../lib/us-board'
import { saveBoardRule } from '../lib/board-rule-client'

test('a claimed US shop reaches the shared board only after its maker confirms; its own pages never close', () => {
  const unconfirmed = { clerk_user_id: 'user_1', metadata: { settings: {} } }
  expect(offUsBoard('us', unconfirmed, AFTER)).toBe(true)
  expect(offUsBoard('us', onBoard(), AFTER)).toBe(false)
  expect(hiddenFromUsBoard('us', unconfirmed, AFTER)).toBe(false) // what the shop and item pages ask
  expect(offUsBoard('mx', unconfirmed, AFTER)).toBe(false)
  // An unclaimed import keeps decision 4's date: nobody can confirm for it.
  expect(offUsBoard('us', { clerk_user_id: null }, BEFORE)).toBe(false)
  expect(offUsBoard('us', { clerk_user_id: null }, AFTER)).toBe(true)
})

test('the stored date is the server\'s, the first one stands, and only an exact yes counts', () => {
  const now = new Date('2026-12-05T10:00:00.000Z')
  expect(nextBoardRule({ accepted: true, accepted_at: '1999-01-01' }, {}, now)).toEqual({ accepted_at: now.toISOString() })
  for (const no of [null, {}, { accepted: 'true' }, { accepted: false }, { accepted_at: '2026-01-01' }]) expect(nextBoardRule(no, {}, now)).toBeNull()
  expect(nextBoardRule({ accepted: false }, onBoard().metadata, now)).toEqual({ accepted_at: '2026-12-04T00:00:00.000Z' })
  for (const bad of [null, { settings: { board_rule: { accepted_at: 'soon' } } }, { settings: { board_rule: true } }]) expect(boardRuleAcceptedAt(bad)).toBeNull()
})

test('a page of the board is cut AFTER filtering: full pages, an honest total, nothing twice', async () => {
  const rows = Array.from({ length: 230 }, (_, i) => ({ id: `i${i}`, ok: i % 2 === 0 }))
  const asked: number[] = []
  const read = async (p: number, n: number) => { asked.push(p); return rows.slice((p - 1) * n, p * n) }
  const keep = (l: typeof rows) => l.filter((r) => r.ok)
  const second = await boardPage(read, keep, 2, 24)
  expect(asked).toEqual([1, 2, 3])
  expect(second.total).toBe(115)
  expect(second.listings.map((l) => l.id)).toEqual(Array.from({ length: 24 }, (_, i) => `i${(24 + i) * 2}`))
  expect((await boardPage(read, () => [], 1, 24))).toEqual({ listings: [], total: 0 })
  await expect(boardPage(async (p) => { if (p === 2) throw new Error('down'); return rows.slice(0, 100) }, keep, 1, 24)).rejects.toThrow('down')
})

test('saved means it reached the public shop, not only our own table', async () => {
  const answer = (status: number, body: unknown) => ({ fetch: (async () => new Response(JSON.stringify(body), { status })) as typeof fetch })
  expect(await saveBoardRule(answer(200, { ok: true, storefront_synced: true }))).toBe(true)
  expect(await saveBoardRule(answer(200, { ok: true, storefront_synced: false }))).toBe(false)
  expect(await saveBoardRule(answer(500, {}))).toBe(false)
  expect(await saveBoardRule({ fetch: (async () => { throw new Error('offline') }) as typeof fetch })).toBe(false)
})

test('every screen that publishes asks, and a link that names the wrong country is forwarded', () => {
  const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  expect(src('app/(shell)/sell/SellWizard.tsx')).toContain("if (askBoardRule && !boardRule) errs.boardRule")
  expect(src('app/(shell)/p2s/_components/KeptShop.tsx')).toContain('(askBoardRule && !boardRule)')
  expect(src('app/(shell)/shop/manage/ManageDashboard.tsx')).toContain('{askBoardRule ? <BoardRuleCard /> : null}')
  expect(src('app/api/sell/shop/route.ts')).toContain('nextBoardRule(requested, existingMeta)')
  expect(src('app/(shell)/s/[slug]/ShopRenderer.tsx')).toContain('permanentRedirect(`/${shopMarket.market_code}/s/${shop.slug}`)')
  expect(src('app/(shell)/l/[id]/ListingRenderer.tsx')).toContain('permanentRedirect(`/us/l/${us.id}`)')
})
