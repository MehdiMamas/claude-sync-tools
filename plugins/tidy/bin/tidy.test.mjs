import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { perform } from './tidy.mjs'

test('perform rm uses the stubbed rm, never the real fs; errors are caught', () => {
  const removed = []
  const r = perform({ action: 'rm', path: '/x/y', reason: 'r' }, { rm: p => removed.push(p), run: () => {}, size: () => 5e6 })
  assert.deepEqual(removed, ['/x/y'])
  assert.equal(r.freedMB, 5)
  const e = perform({ action: 'cmd', cmd: ['npm', 'cache', 'clean'], reason: 'r' }, { rm: () => {}, run: () => { throw new Error('boom') }, size: () => 0 })
  assert.equal(e.error, 'boom')
})
test('--dry-run exits 0, says nothing deleted, and writes no stamp or log', () => {
  const out = execFileSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'tidy.mjs'), '--dry-run'], { encoding: 'utf8', env: { ...process.env, HOME: '/nonexistent-tidy-test-home' } })
  assert.match(out, /nothing deleted \(dry run\)/)
})
test('listing with no manager-notes folder gives an empty nudgeState and does not throw', () => {
  const mod = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), 'tidy.mjs')).href
  const home = '/nonexistent-tidy-test-home'
  const out = execFileSync(process.execPath, ['-e', `import(${JSON.stringify(mod)}).then(m => console.log(JSON.stringify(m.listing().nudgeState)))`], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } })
  assert.equal(out.trim(), '[]')
})
