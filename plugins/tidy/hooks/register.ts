import type { Register } from 'claude-code'
import { freedTodayMB, shouldWarn, warnLine } from './logic.ts'

type State = { lastWarn?: number }

// One line of context when the disk is low, at most once per hour per session. Fails open.
async function warning($: any, s: State): Promise<string | undefined> {
  try {
    const out = await $.process.run(['node', `${$.plugin.root}/bin/tidy.mjs`, '--free'], { timeoutMs: 5000 })
    const r = JSON.parse(out.stdout.trim().split('\n').pop() ?? '{}') as { freeGB?: number; log?: string }
    const now = Date.now()
    if (typeof r.freeGB !== 'number' || !shouldWarn(r.freeGB, s.lastWarn, now)) return undefined
    s.lastWarn = now

    return warnLine(r.freeGB, freedTodayMB(r.log ?? '', now))
  } catch {
    return undefined
  }
}

export const register: Register = on => {
  const s: State = {}

  // Session start: once a day (throttled inside tidy.mjs) a detached cleanup runs in the background.
  on('session.start', async ($, e, next) => {
    try {
      void $.process.run(['node', `${$.plugin.root}/bin/tidy.mjs`, '--auto'], { timeoutMs: 5000 }).catch(() => {})
    } catch {
      // Never slow or break session start.
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // The low-disk line rides on the prompt (session.start carries no context).
  on('prompt.submit', async ($, e, next) => {
    const line = await warning($, s)

    return next(line ? { ...e, context: [...(e.context ?? []), line] } : e)
  }).catch(($, e, next) => next(e))
}
