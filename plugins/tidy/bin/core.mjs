// Pure, dependency-free logic for the tidy mod (shared by the hook and bin/tidy.mjs). No fs, no exec.
export const INTERVAL_MS = 24 * 60 * 60 * 1000
export const WARN_EVERY_MS = 60 * 60 * 1000
export const LOW_DISK_GB = 20
const DAY = 24 * 60 * 60 * 1000
export const CAPS = {
  derivedDataDays: 7,
  archivesKeep: 2,
  gradleMaxBytes: 5e9,
  gradleEntryDays: 14,
  gradleDaemonLogDays: 7,
  npmMaxBytes: 3e9,
  dockerUntil: '168h',
  claudeTmpDays: 2,
  ciWaitDays: 7,
  batchLogDays: 14,
  verifyLogDays: 2,
  lessonDays: 180,
  nudgeStateDays: 7,
}

// True when the stamp (ms epoch, or undefined/NaN) is older than 24 h.
export const due = (stampMtime, now) => !(Number.isFinite(stampMtime) && now - stampMtime < INTERVAL_MS)

// True when `ps -Ao comm,args` output shows a build running that the cleanup must not disturb.
export function busy(psOutput) {
  return String(psOutput).split('\n').some(l =>
    /xcodebuild/.test(l) || /Runner\.Worker/.test(l) || /\bdocker\s+build\b/.test(l) ||
    /(gradlew|GradleWrapperMain|\bgradle\b)\s.*\b(assemble|build|bundle|install|test)/i.test(l) || /GradleDaemon.*\bBusy\b/.test(l))
}

// A hook warning at most once per WARN_EVERY_MS, and only under LOW_DISK_GB free.
export const shouldWarn = (freeGBNow, lastWarnMs, now) =>
  Number.isFinite(freeGBNow) && freeGBNow < LOW_DISK_GB && !(Number.isFinite(lastWarnMs) && now - lastWarnMs < WARN_EVERY_MS)

// Sum of freedMB from log.jsonl text for lines in the last 24 h.
export function freedTodayMB(logText, now) {
  let sum = 0
  for (const line of String(logText).split('\n')) {
    try { const r = JSON.parse(line); if (now - r.t < DAY && Number.isFinite(r.freedMB)) sum += r.freedMB } catch {}
  }

  return Math.round(sum)
}

export const warnLine = (freeGBNow, freedMB) =>
  `Disk low: ${Math.round(freeGBNow * 10) / 10} GB free (tidy freed ${Math.round(freedMB / 100) / 10} GB today, log ~/.claude/tidy/log.jsonl)`

const within = (root, p) => typeof p === 'string' && p.startsWith(root.endsWith('/') ? root : root + '/') && !p.split('/').includes('..')
const older = (e, days, now) => now - e.mtimeMs > days * DAY

// Turns a stubbed filesystem listing into actions: { action: 'rm', path, reason } | { action: 'cmd', cmd: argv, reason }.
// listing: { home, tmpdir, platform, derivedData:[{path,mtimeMs}], archives:[{path,app,mtimeMs}],
//   gradleBytes, gradleEntries:[{path,mtimeMs}], gradleDaemonLogs:[{path,mtimeMs}], npmBytes, dockerOk,
//   claudeTmp:[{path,mtimeMs}], ciWait:[...], batchLogs:[...], verifyLogs:[...], lessons:[...], nudgeState:[...] }
// Every rm path must lie under a fixed root; anything else is dropped.
export function plan(l, now) {
  const mac = l.platform === 'darwin'
  const roots = {
    dd: `${l.home}/Library/Developer/Xcode/DerivedData`,
    arch: `${l.home}/Library/Developer/Xcode/Archives`,
    gradle: `${l.home}/.gradle`,
    claudeTmp: '/private/tmp',
    ciWait: `${l.home}/.claude/session-manager/ci-wait`,
    batch: `${l.home}/.claude/session-manager/batch-gate/logs`,
    verify: `${l.tmpdir}/verify`,
    lessons: `${l.home}/.claude/session-manager/lessons`,
    nudge: `${l.home}/.claude/session-manager/manager-notes`,
  }
  const out = []
  const rm = (root, e, reason) => { if (within(root, e.path)) out.push({ action: 'rm', path: e.path, reason }) }

  if (mac) {
    for (const e of l.derivedData ?? []) if (older(e, CAPS.derivedDataDays, now)) rm(roots.dd, e, `DerivedData not modified in ${CAPS.derivedDataDays} days`)
    out.push({ action: 'cmd', cmd: ['xcrun', 'simctl', 'delete', 'unavailable'], reason: 'unavailable simulators' })
    const byApp = new Map()
    for (const a of l.archives ?? []) { if (!a.app) continue; byApp.set(a.app, [...(byApp.get(a.app) ?? []), a]) }
    for (const [app, list] of byApp) {
      list.sort((x, y) => y.mtimeMs - x.mtimeMs)
      for (const a of list.slice(CAPS.archivesKeep)) rm(roots.arch, a, `archive of ${app} beyond the newest ${CAPS.archivesKeep}`)
    }
  }
  if ((l.gradleBytes ?? 0) > CAPS.gradleMaxBytes) {
    for (const e of l.gradleEntries ?? []) if (older(e, CAPS.gradleEntryDays, now)) rm(roots.gradle, e, `gradle cache over 5 GB, entry older than ${CAPS.gradleEntryDays} days`)
    for (const e of l.gradleDaemonLogs ?? []) if (older(e, CAPS.gradleDaemonLogDays, now)) rm(roots.gradle, e, `gradle daemon log older than ${CAPS.gradleDaemonLogDays} days`)
  }
  if ((l.npmBytes ?? 0) > CAPS.npmMaxBytes) out.push({ action: 'cmd', cmd: ['npm', 'cache', 'clean', '--force'], reason: 'npm cache over 3 GB' })
  if (l.dockerOk) {
    out.push({ action: 'cmd', cmd: ['docker', 'builder', 'prune', '-f', '--filter', `until=${CAPS.dockerUntil}`], reason: 'docker build cache older than 7 days' })
    out.push({ action: 'cmd', cmd: ['docker', 'image', 'prune', '-f'], reason: 'dangling docker images' })
  }
  for (const e of l.claudeTmp ?? []) if (older(e, CAPS.claudeTmpDays, now) && /^\/private\/tmp\/claude-[^/]+\/[^/]+\/[^/]+$/.test(e.path)) rm(roots.claudeTmp, e, `Claude session temp folder not modified in ${CAPS.claudeTmpDays} days`)
  for (const e of l.ciWait ?? []) if (older(e, CAPS.ciWaitDays, now)) rm(roots.ciWait, e, `ci-wait file older than ${CAPS.ciWaitDays} days`)
  for (const e of l.batchLogs ?? []) if (older(e, CAPS.batchLogDays, now)) rm(roots.batch, e, `batch-gate log older than ${CAPS.batchLogDays} days`)
  for (const e of l.verifyLogs ?? []) if (older(e, CAPS.verifyLogDays, now)) rm(roots.verify, e, `verify log older than ${CAPS.verifyLogDays} days`)
  for (const e of l.lessons ?? []) if (older(e, CAPS.lessonDays, now)) rm(roots.lessons, e, `lessons log older than ${CAPS.lessonDays} days`)
  for (const e of l.nudgeState ?? []) if (older(e, CAPS.nudgeStateDays, now) && /^\/[^/]+\/(fanout|desk)-last\.txt$/.test(String(e.path).slice(roots.nudge.length))) rm(roots.nudge, e, `Stop-nudge state file not modified in ${CAPS.nudgeStateDays} days`)

  return out
}
