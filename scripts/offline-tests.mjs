#!/usr/bin/env node
/**
 * Run every `api` spec that does not need a running site, and fail on any real failure.
 *
 * The full suite used to run only against a Vercel preview, on a label nobody added, so 14 specs stayed red on `main`
 * without anyone seeing it (2026-12-30). This points the suite at a dead local address: a spec that needs the network
 * fails to connect and is counted, not judged; everything else must pass. It never touches production.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Only the first line, and never a failed `expect`: a source-reading spec prints the file it read, and one that merely
// contained the word "connect" used to pass for a network error and hide a real failure.
const isNetwork = (message) => !/^(Error: )?expect\(/.test(message) && /ECONNREFUSED|fetch failed|connect /.test(message.split('\n')[0])
// Specs that inspect `next build` output say so when there is none. CI runs this after the build, so there they count.
const NO_BUILD = /^Error: UNAVAILABLE — buil[dt]/
const built = existsSync('.next/BUILD_ID')
const file = join(mkdtempSync(join(tmpdir(), 'offline-')), 'report.json')
spawnSync('npx', ['playwright', 'test', '--project=api', '--reporter=json', '--retries=0', process.env.CI ? '--workers=100%' : '--workers=50%', ...process.argv.slice(2)], {
  // CI builds with a localhost site address; the specs check the default, so they must not inherit it.
  env: { ...process.env, NEXT_PUBLIC_SITE_URL: undefined, PLAYWRIGHT_BASE_URL: 'http://127.0.0.1:9', PLAYWRIGHT_JSON_OUTPUT_NAME: file },
  stdio: ['ignore', 'ignore', 'inherit'], // the summary below is the output,
})

const report = JSON.parse(readFileSync(file, 'utf8')) // no report means nothing ran: let it throw
const real = []
let network = 0
let needBuild = 0
const visit = (suite) => {
  for (const spec of suite.specs ?? []) for (const test of spec.tests) {
    const last = test.results.at(-1)
    if (!last || last.status === 'passed' || last.status === 'skipped') continue
    const message = (last.error?.message ?? last.status).replace(/\u001b\[[0-9;]*m/g, '')
    if (isNetwork(message)) network++
    else if (!built && NO_BUILD.test(message)) needBuild++
    else real.push(`${spec.file} :: ${spec.title}\n    ${message.split('\n').slice(0, 14).join('\n    ')}`)
  }
  for (const child of suite.suites ?? []) visit(child)
}
report.suites.forEach(visit)
for (const error of report.errors ?? []) real.push(error.message ?? String(error))
console.log(`${report.stats.expected} passed, ${network} need a running site, ${needBuild} need a build, ${real.length} failed`)
if (real.length) console.error(`\n${real.join('\n\n')}`)
process.exit(real.length || report.stats.expected === 0 ? 1 : 0)
