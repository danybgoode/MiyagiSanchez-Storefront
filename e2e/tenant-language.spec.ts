import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

/**
 * A shop on its own domain never lands on the platform's English page.
 *
 * On a tenant domain the shop home is a transparent rewrite of `/`, so the client sees `/` — the platform's front
 * door in `URL_LANGUAGE_TWINS` — and the language switch in the shop's chrome hopped English browsers (and EN
 * clicks) to `/en`, the platform's English landing, under the shop's address (tienda.panfleto.com.mx, 2026-12-01).
 */
const ROOT = path.resolve(import.meta.dirname, '..')
const source = (relativePath: string) => readFileSync(path.join(ROOT, relativePath), 'utf8')

test('the shop chrome renders its language switch in place, never hopping to a twin page', () => {
  expect(source('app/(shell)/s/[slug]/ChannelLayout.tsx')).toMatch(/<LanguageSwitch[^>]*\binPlace\b/)
  const sw = source('app/components/LanguageSwitch.tsx')
  expect(sw).toMatch(/if \(inPlace\) return/)
  expect(sw).toMatch(/inPlace \? null : languageSwitchTarget/)
})

test('a tenant domain sends /en home instead of serving the platform landing', () => {
  const mw = source('middleware.ts')
  const tenantBranch = mw.slice(mw.indexOf("headers.set('x-miyagi-channel', 'custom')"), mw.indexOf('Every other path serves natively'))
  expect(tenantBranch).toMatch(/path === '\/en'/)
  expect(tenantBranch).toMatch(/NextResponse\.redirect\(home\)/)
})
