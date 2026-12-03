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

test('the filter reports how many it removed so totals stay honest', () => {
  const r = withoutHiddenUsShops('us', [{ shop: { clerk_user_id: null } }, { shop: { clerk_user_id: 'user_1' } }], AFTER)
  expect(r).toMatchObject({ removed: 1 })
  expect(r.listings).toHaveLength(1)
})
