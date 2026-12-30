import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { pickMirrorRow, pickOwnedRow } from '../lib/active-shop-core'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8')
const files = (pattern: string) => execSync(`git grep -lE "${pattern}" -- lib app`, { cwd: ROOT }).toString().trim().split('\n')
const row = (id: string, sellerId?: string) => ({ id, metadata: sellerId ? { medusa_seller_id: sellerId } : {} })

test.describe('one login, several shops', () => {
  test('the device cookie picks among owned rows only', () => {
    const rows = [row('a', 'sel_a'), row('b', 'sel_b')]
    expect(pickOwnedRow(rows, 'sel_b')?.id).toBe('b')
    expect(pickOwnedRow(rows, 'sel_someone_else')).toBeUndefined()
    expect(pickOwnedRow(rows, undefined)).toBeUndefined()
  })

  test("saving one brand never lands in the other brand's row", () => {
    expect(pickMirrorRow([row('a', 'sel_a'), row('b', 'sel_b')], 'sel_b')?.id).toBe('b')
    expect(pickMirrorRow([row('a', 'sel_a')], 'sel_new')).toBeUndefined() // a second shop gets its own row
    expect(pickMirrorRow([row('old')], 'sel_a')?.id).toBe('old') // a lone row that never recorded its seller
    expect(pickMirrorRow([row('old'), row('older')], 'sel_a')).toBeUndefined()
  })

  test('no code looks for «the» shop of a person by owner alone', () => {
    // These read one exact shop, a list of them, or the shop of somebody who has just opened their first.
    const allowed = new Set(['lib/active-shop.ts', 'lib/provisioning.ts', 'lib/shop-presentation/preview.ts', 'lib/shop-created-welcome.ts'])
    const lookup = /\.from\('marketplace_shops'\)(?:(?!\.from\()[\s\S]){0,400}?\.eq\('clerk_user_id'/
    expect(files("marketplace_shops").filter((f) => !allowed.has(f) && lookup.test(read(f)))).toEqual([])
  })

  test('every signed-in call to the seller backend says which shop', () => {
    const missing = files('/store/sellers/me').filter((f) => {
      const code = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      return /fetch\([^)]*\/store\/sellers\/me/i.test(code) && /Authorization: `Bearer/.test(code) && !code.includes('activeShopHeader()')
    })
    expect(missing).toEqual([])
  })

  test("an agent's settings change is pinned to the agent's own shop", () => {
    expect(read('app/api/ucp/mcp/route.ts')).toContain('applyStoreConfig(shop.clerk_user_id, null, raw as StoreConfigManifest, shop.id)')
  })
})
