#!/usr/bin/env node
// UserPromptSubmit hook: when a prompt picks or implies a platform, tool, library or architecture,
// tells Claude to research alternatives and argue against the pick before planning.
// Fail-open: any error means no output.
import { pathToFileURL } from 'node:url'

const PLATFORMS = 'vercel|cloudflare|netlify|aws|gcp|azure|firebase|supabase|heroku|render|fly\\.io|railway|postgres|mongodb|redis|sqlite|prisma|next\\.js|react|vue|svelte|expo|flutter|electron|tauri'
const PATTERNS = [
  /\bnew project\b/,
  /\bstart (a|an|the)? ?(new )?project\b/,
  /\bbuild (an|a new) app\b/,
  /\b(which|what) (host|hosting|database|db|framework|library|stack|provider|cloud|tool)\b/,
  /\bshould (we|i) use\b/,
  /\blet'?s use\b/,
  /\blets use\b/,
  /\bswitch to\b/,
  /\bmigrate to\b/,
  // a bare "go with A" or "deploy to prod" answers or runs something; only a named platform is a pick
  new RegExp(`\\b(use|go with|deploy (to|on)) (${PLATFORMS})(?![\\w.])`),
]

// True when the prompt starts or picks something.
export function isChoicePrompt(prompt) {
  const p = String(prompt || '').toLowerCase()
  if (!p || p.includes('<task-notification>')) return false
  return PATTERNS.some(re => re.test(p))
}

export function buildContext() {
  return [
    'This prompt picks or implies a platform, tool, library or architecture. Before planning:',
    '(1) Research current alternatives, including the newest, fetched this session, with sources.',
    '(2) Argue against the user\'s pick or your first idea when something is better (cost and free tier, fit, lock-in, maturity, speed).',
    '(3) Put a lettered decision to the user with the recommended option first and sources beside each claim, plus an "Alternatives" section in the Plan.',
    'If the pick is clearly best, say so in one line with the sources. Never default to an attached connector or MCP. Never mention this note.',
  ].join('\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    let raw = ''
    for await (const c of process.stdin) raw += c
    let input = {}
    try { input = JSON.parse(raw) } catch { /* no json */ }
    if (isChoicePrompt(input.prompt)) {
      process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: buildContext() } })}\n`)
    }
  } catch {
    // fail open
  }
}
