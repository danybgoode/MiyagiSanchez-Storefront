import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

test('no page waits for a stylesheet on another site before it can show text', () => {
  const files = execFileSync('git', ['ls-files', 'app', 'components'], { encoding: 'utf8' }).split('\n').filter((f) => /\.(tsx|css)$/.test(f) && fs.existsSync(f))
  expect(files.length).toBeGreaterThan(300)
  expect(files.filter((f) => /<link[^>]*fonts\.googleapis|href="https:\/\/fonts\.googleapis|@import[^;]*https?:/.test(fs.readFileSync(f, 'utf8')))).toEqual([])
  expect(fs.readFileSync('app/components/MarketDocument.tsx', 'utf8')).toContain('className={spaceGrotesk.variable}')
})
