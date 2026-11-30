#!/usr/bin/env node
// chat-links CLI: node chat-links.mjs link --quote <text> --out <dir> (--transcript <file> | --session <id> --home <dir>)
// Renders the transcript to <out>/<session>.html (again only when the transcript grew), finds the latest
// message holding the quote and writes a small redirect file <out>/<session>-m<n>.html. Prints one JSON line:
// { ok, url, index, messages, ms } or { ok: false, error }. The logic is in render-core.mjs; this is only the disk.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'

import { findTranscript, linkWith } from './render-core.mjs'

function parseArgs(argv) {
  const o = {}
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i].replace(/^--/, '')
    if (k === 'decision') o.decision = true
    else o[k] = argv[++i]
  }

  return o
}

const io = {
  read: p => readFileSync(p, 'utf8'),
  write: (p, t) => writeFileSync(p, t),
  stat: p => (existsSync(p) ? statSync(p) : null),
  list: d => (existsSync(d) ? readdirSync(d) : []),
  mkdir: d => mkdirSync(d, { recursive: true }),
}
const abs = p => resolve(p).replaceAll('\\', '/')

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const [mode, ...rest] = process.argv.slice(2)
  const o = parseArgs(rest)
  let result
  try {
    const transcript = o.transcript || (o.session && o.home ? findTranscript(io, abs(o.home), o.session) : null)
    if (mode !== 'link' || !o.quote || !o.out) result = { ok: false, error: 'usage: link --quote <text> --out <dir> (--transcript <file> | --session <id> --home <dir>)' }
    else if (!transcript || !existsSync(transcript)) result = { ok: false, error: 'This chat\'s transcript file was not found.' }
    else result = linkWith(io, { transcript: abs(transcript), quote: o.quote, out: abs(o.out), decision: o.decision === true })
  } catch (e) {
    result = { ok: false, error: String(e?.message ?? e) }
  }
  process.stdout.write(`${JSON.stringify(result)}\n`)
}
