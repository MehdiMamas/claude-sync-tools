import { test } from 'node:test'
import assert from 'node:assert/strict'
import { busy, due, freedTodayMB, plan, shouldWarn, warnLine } from './core.mjs'

const DAY = 86400000
const now = 1_800_000_000_000
const H = '/Users/x'
const base = { home: H, tmpdir: '/var/folders/t', platform: 'darwin', dockerOk: false }
const acts = l => plan({ ...base, ...l }, now)
const rms = l => acts(l).filter(a => a.action === 'rm').map(a => a.path)

test('due after 24 h, not before', () => {
  assert.equal(due(now - 25 * 3600e3, now), true)
  assert.equal(due(now - 23 * 3600e3, now), false)
  assert.equal(due(undefined, now), true)
})
test('busy sees xcodebuild, Runner.Worker, docker build, gradle build', () => {
  for (const l of ['xcodebuild xcodebuild -scheme A', 'Runner.Worker /x/Runner.Worker', 'docker docker build .', 'java GradleWrapperMain assembleRelease']) assert.equal(busy(`bash -l\n${l}\n`), true)
  assert.equal(busy('bash -l\nnode foo.js\n'), false)
})
test('DerivedData newer than 7 days is kept, older deleted', () => {
  const p = `${H}/Library/Developer/Xcode/DerivedData`
  assert.deepEqual(rms({ derivedData: [{ path: `${p}/new`, mtimeMs: now - 6 * DAY }, { path: `${p}/old`, mtimeMs: now - 8 * DAY }] }), [`${p}/old`])
})
test('archives: newest 2 per app kept', () => {
  const p = `${H}/Library/Developer/Xcode/Archives/d`
  const mk = (n, app, d) => ({ path: `${p}/${n}.xcarchive`, app, mtimeMs: now - d * DAY })
  const r = rms({ archives: [mk('a1', 'A', 1), mk('a2', 'A', 2), mk('a3', 'A', 3), mk('a4', 'A', 4), mk('b1', 'B', 9), mk('u', '', 99)] })
  assert.deepEqual(r.sort(), [`${p}/a3.xcarchive`, `${p}/a4.xcarchive`])
})
test('gradle and npm only over their caps', () => {
  const e = [{ path: `${H}/.gradle/caches/build-cache-1/x`, mtimeMs: now - 20 * DAY }, { path: `${H}/.gradle/caches/transforms-3/y`, mtimeMs: now - 1 * DAY }]
  assert.deepEqual(rms({ gradleBytes: 4e9, gradleEntries: e }), [])
  assert.deepEqual(rms({ gradleBytes: 6e9, gradleEntries: e }), [e[0].path])
  const has = l => acts(l).some(a => a.cmd?.[0] === 'npm')
  assert.equal(has({ npmBytes: 2e9 }), false)
  assert.equal(has({ npmBytes: 4e9 }), true)
})
test('docker skipped when docker info fails; never volumes or -a', () => {
  assert.equal(acts({ dockerOk: false }).some(a => a.cmd?.[0] === 'docker'), false)
  const d = acts({ dockerOk: true }).filter(a => a.cmd?.[0] === 'docker')
  assert.equal(d.length, 2)
  for (const a of d) assert.ok(!a.cmd.includes('volume') && !a.cmd.includes('-a') && !a.cmd.includes('container'))
})
test('Xcode steps skipped off macOS', () => {
  const r = plan({ ...base, platform: 'linux', derivedData: [{ path: `${H}/Library/Developer/Xcode/DerivedData/o`, mtimeMs: 0 }] }, now)
  assert.equal(r.length, 0)
})
test('claude temp, ci-wait, batch and verify logs by age', () => {
  const r = rms({
    claudeTmp: [{ path: '/private/tmp/claude-501/proj/old', mtimeMs: now - 3 * DAY }, { path: '/private/tmp/claude-501/proj/new', mtimeMs: now - DAY }],
    ciWait: [{ path: `${H}/.claude/session-manager/ci-wait/a`, mtimeMs: now - 8 * DAY }],
    batchLogs: [{ path: `${H}/.claude/session-manager/batch-gate/logs/a`, mtimeMs: now - 15 * DAY }, { path: `${H}/.claude/session-manager/batch-gate/logs/b`, mtimeMs: now - 13 * DAY }],
    verifyLogs: [{ path: '/var/folders/t/verify/v.log', mtimeMs: now - 3 * DAY }],
  })
  assert.deepEqual(r, ['/private/tmp/claude-501/proj/old', `${H}/.claude/session-manager/ci-wait/a`, `${H}/.claude/session-manager/batch-gate/logs/a`, '/var/folders/t/verify/v.log'])
})
test('lessons log files by age: 181 days planned, 179 kept, other folders ignored', () => {
  const r = rms({ lessons: [
    { path: `${H}/.claude/session-manager/lessons/2026-01.jsonl`, mtimeMs: now - 181 * DAY },
    { path: `${H}/.claude/session-manager/lessons/2026-02.jsonl`, mtimeMs: now - 179 * DAY },
    { path: `${H}/.claude/session-manager/lessons-x/2026-01.jsonl`, mtimeMs: now - 400 * DAY },
  ] })
  assert.deepEqual(r, [`${H}/.claude/session-manager/lessons/2026-01.jsonl`])
})
const NR = `${H}/.claude/session-manager/manager-notes`
const ns = (path, d) => ({ path, mtimeMs: now - d * DAY })
test('nudge state: fanout-last.txt and desk-last.txt older than 7 days are planned, one folder each', () => {
  assert.deepEqual(rms({ nudgeState: [ns(`${NR}/s1/fanout-last.txt`, 8), ns(`${NR}/s2/desk-last.txt`, 8)] }), [`${NR}/s1/fanout-last.txt`, `${NR}/s2/desk-last.txt`])
})
test('nudge state: a file modified 6 days ago is kept', () => {
  assert.deepEqual(rms({ nudgeState: [ns(`${NR}/s1/fanout-last.txt`, 6), ns(`${NR}/s1/desk-last.txt`, 6)] }), [])
})
test('nudge state: other old files of the session folder are never planned', () => {
  assert.deepEqual(rms({ nudgeState: ['manager-notes.md', 'native-agents.json', 'backlog-off'].map(n => ns(`${NR}/s1/${n}`, 90)) }), [])
})
test('nudge state: lookalike root, deeper nesting and other names are dropped', () => {
  assert.deepEqual(rms({ nudgeState: [ns(`${H}/.claude/session-manager/manager-notes-x/s1/desk-last.txt`, 90), ns(`${NR}/s1/sub/desk-last.txt`, 90), ns(`${NR}/desk-last.txt`, 90), ns(`${NR}/s1/desk-last.txt.bak`, 90), ns(`${NR}/../x/s1/desk-last.txt`, 90)] }), [])
})

test('plan never returns a path outside the fixed roots (gh-runners, apps, ..)', () => {
  const old = 0
  const r = rms({
    derivedData: [{ path: `${H}/.gh-runners/x`, mtimeMs: old }, { path: `${H}/Library/Developer/Xcode/DerivedData/../../x`, mtimeMs: old }],
    gradleBytes: 9e9, gradleEntries: [{ path: '/Applications/Foo.app', mtimeMs: old }],
    claudeTmp: [{ path: '/private/tmp/other/a/b', mtimeMs: old }, { path: '/private/tmp/claude-1', mtimeMs: old }],
    ciWait: [{ path: `${H}/.claude/session-manager/ci-wait-evil/a`, mtimeMs: old }],
  })
  assert.deepEqual(r, [])
})
test('low-disk warning: under 20 GB only, once per hour', () => {
  assert.equal(shouldWarn(19, undefined, now), true)
  assert.equal(shouldWarn(21, undefined, now), false)
  assert.equal(shouldWarn(19, now - 30 * 60e3, now), false)
  assert.equal(shouldWarn(19, now - 61 * 60e3, now), true)
  const log = JSON.stringify({ t: now - 3600e3, freedMB: 1500 }) + '\n' + JSON.stringify({ t: now - 2 * DAY, freedMB: 900 })
  assert.equal(freedTodayMB(log, now), 1500)
  assert.equal(warnLine(12.34, 1500), 'Disk low: 12.3 GB free (tidy freed 1.5 GB today, log ~/.claude/tidy/log.jsonl)')
})
