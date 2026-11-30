#!/usr/bin/env node
// Daily cleanup of build caches and Claude temp files, to fixed caps (see core.mjs).
// Usage: tidy.mjs --dry-run   list what would be done, delete nothing
//        tidy.mjs --auto      throttled to once per 24 h, skipped while a build runs, runs detached (SessionStart hook)
//        tidy.mjs --run       do the cleanup now (what --auto spawns)
//        tidy.mjs --free      print {freeGB, log} as one JSON line (used by the hook)
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CAPS, busy, due, plan } from './core.mjs'

const HOME = homedir()
const DIR = join(HOME, '.claude', 'tidy')
const STAMP = join(DIR, 'last-run')
const LOG = join(DIR, 'log.jsonl')
const self = fileURLToPath(import.meta.url)

const sh = (cmd, args, timeout = 60000) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout, windowsHide: true, maxBuffer: 1 << 26 }) } catch { return null } }
const ls = dir => { try { return readdirSync(dir, { withFileTypes: true }) } catch { return [] } }
const mtime = p => { try { return statSync(p).mtimeMs } catch { return 0 } }
// Newest mtime of a folder and its direct children (a folder's own mtime only changes when entries are added or removed).
const newest = p => ls(p).reduce((t, d) => Math.max(t, mtime(join(p, d.name))), mtime(p))
const entries = (dir, filter = () => true, deep = false) => ls(dir).filter(d => filter(d)).map(d => { const path = join(dir, d.name); return { path, mtimeMs: deep ? newest(path) : mtime(path) } })
const sizeOf = p => { let n = 0; try { const s = statSync(p); if (!s.isDirectory()) return s.size; for (const d of ls(p)) if (!d.isSymbolicLink()) n += sizeOf(join(p, d.name)); return n } catch { return n } }
export const freeGB = () => { try { const s = statfsSync(HOME); return (s.bavail * s.bsize) / 1e9 } catch { return NaN } }

function archiveApp(path) {
  const apps = join(path, 'Products', 'Applications')
  for (const d of ls(apps)) if (d.name.endsWith('.app')) {
    const v = sh('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleName', join(apps, d.name, 'Info.plist')], 10000)?.trim()
    if (v) return v
  }
  return sh('/usr/libexec/PlistBuddy', ['-c', 'Print :Name', join(path, 'Info.plist')], 10000)?.trim() || ''
}

export function listing() {
  const mac = process.platform === 'darwin'
  const g = join(HOME, '.gradle')
  const xc = join(HOME, 'Library', 'Developer', 'Xcode')
  const gradleSub = ls(join(g, 'caches')).filter(d => d.isDirectory() && /^(build-cache-|transforms-)/.test(d.name))
  return {
    home: HOME, tmpdir: tmpdir(), platform: process.platform,
    derivedData: mac ? entries(join(xc, 'DerivedData'), d => d.isDirectory() && d.name !== 'ModuleCache.noindex', true) : [],
    archives: mac ? ls(join(xc, 'Archives')).filter(d => d.isDirectory()).flatMap(d => entries(join(xc, 'Archives', d.name), x => x.name.endsWith('.xcarchive'))).map(a => ({ ...a, app: archiveApp(a.path) })) : [],
    gradleBytes: sizeOf(join(g, 'caches')),
    gradleEntries: gradleSub.flatMap(d => entries(join(g, 'caches', d.name))),
    gradleDaemonLogs: ls(join(g, 'daemon')).filter(d => d.isDirectory()).flatMap(d => entries(join(g, 'daemon', d.name), x => x.name.endsWith('.log'))),
    npmBytes: sizeOf(join(HOME, '.npm', '_cacache')),
    dockerOk: sh('docker', ['info'], 15000) !== null,
    claudeTmp: ls('/private/tmp').filter(d => d.isDirectory() && d.name.startsWith('claude-')).flatMap(d => ls(join('/private/tmp', d.name)).filter(p => p.isDirectory()).flatMap(p => entries(join('/private/tmp', d.name, p.name), x => x.isDirectory(), true))),
    ciWait: entries(join(HOME, '.claude', 'session-manager', 'ci-wait'), d => d.isFile()),
    batchLogs: entries(join(HOME, '.claude', 'session-manager', 'batch-gate', 'logs'), d => d.isFile()),
    verifyLogs: entries(join(tmpdir(), 'verify'), d => d.isFile()),
    lessons: entries(join(HOME, '.claude', 'session-manager', 'lessons'), d => d.isFile()),
    nudgeState: ls(join(HOME, '.claude', 'session-manager', 'manager-notes')).filter(d => d.isDirectory()).flatMap(d => entries(join(HOME, '.claude', 'session-manager', 'manager-notes', d.name), x => x.isFile() && /^(fanout|desk)-last\.txt$/.test(x.name))),
  }
}

const logLine = r => { try { mkdirSync(DIR, { recursive: true }); appendFileSync(LOG, JSON.stringify({ t: Date.now(), ...r }) + '\n') } catch {} }

// Runs one action; errors are caught and logged, never thrown.
export function perform(a, io = { rm: p => rmSync(p, { recursive: true, force: true }), run: c => execFileSync(c[0], c.slice(1), { stdio: 'ignore', timeout: 600000, windowsHide: true }), size: sizeOf }) {
  try {
    if (a.action === 'rm') { const mb = io.size(a.path) / 1e6; io.rm(a.path); return { step: a.reason, freedMB: Math.round(mb) } }
    const before = freeGB(); io.run(a.cmd); return { step: a.cmd.join(' '), freedMB: Math.max(0, Math.round((freeGB() - before) * 1000)) || 0 }
  } catch (e) { return { step: a.reason, freedMB: 0, error: String(e?.message ?? e).slice(0, 200) } }
}

const a = process.argv.slice(2)
if (process.argv[1] === self) {
  if (a.includes('--free')) {
    let log = ''
    try { log = readFileSync(LOG, 'utf8').split('\n').slice(-200).join('\n') } catch {}
    console.log(JSON.stringify({ freeGB: freeGB(), log }))
  } else if (a.includes('--dry-run')) {
    const acts = plan(listing(), Date.now())
    for (const x of acts) console.log(x.action === 'rm' ? `DELETE ${x.path}  (${x.reason}, ${Math.round(sizeOf(x.path) / 1e6)} MB)` : `RUN    ${x.cmd.join(' ')}  (${x.reason})`)
    console.log(`${acts.length} actions, nothing deleted (dry run). Disk free: ${freeGB().toFixed(1)} GB. Caps: ${JSON.stringify(CAPS)}`)
  } else if (a.includes('--auto')) {
    let stamp = NaN
    try { stamp = statSync(STAMP).mtimeMs } catch {}
    if (due(stamp, Date.now()) && !busy(sh('ps', ['-Ao', 'comm,args']) ?? '')) {
      mkdirSync(DIR, { recursive: true })
      writeFileSync(STAMP, String(Date.now()))
      spawn(process.execPath, [self, '--run'], { detached: process.platform !== 'win32', stdio: 'ignore', windowsHide: true }).unref()
    }
  } else if (a.includes('--run')) {
    for (const x of plan(listing(), Date.now())) logLine(perform(x))
  } else console.log('usage: tidy.mjs --dry-run | --auto | --run | --free')
}
