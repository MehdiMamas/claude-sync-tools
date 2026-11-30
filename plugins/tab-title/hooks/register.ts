import type { EngineInterface, Register } from 'claude-code'

import { buildTitle, isBossFile, isInteractive, platformOf, projectDir, projectName, setTitleArgv, tildePath, topicOf, withBoss } from './title'

// One title per session: `<project> · <folder> · <topic>`, the topic from the latest real prompt. Claude Code's own title
// updates are switched off in settings.shared.json (CLAUDE_CODE_DISABLE_TERMINAL_TITLE); the title is applied
// again when each turn ends in case anything else wrote one.
type State = { current?: string; topic?: string; project?: string; folder?: string; interactive?: boolean; isBoss: boolean; platform: ReturnType<typeof platformOf> }

async function apply($: EngineInterface, s: State) {
  try {
    if (s.interactive === undefined) {
      s.interactive = isInteractive({ smParent: await $.env.get('SM_PARENT'), childSession: await $.env.get('CLAUDE_CODE_CHILD_SESSION') })
      s.platform = platformOf(await $.env.get('OS'))
    }
    if (!s.interactive) return
    if (s.project === undefined) {
      const cwd = await $.session.cwd()
      const top = await $.process.run(['git', 'rev-parse', '--show-toplevel'], { cwd, timeoutMs: 1500 }).catch(() => undefined)
      const tl = top && top.exitCode === 0 ? top.stdout : undefined
      s.project = projectName(cwd, tl)
      s.folder = tildePath(projectDir(cwd, tl), (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')))
    }
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    const boss = isBossFile(await $.fs.read(`${home}/.claude/session-manager/boss.json`).catch(() => ''), await $.session.id())
    s.isBoss = boss
    const title = withBoss(buildTitle(s.project, s.topic, s.folder), boss)
    s.current = title
    await $.process.run(setTitleArgv(s.platform, title), { timeoutMs: 5000 })
  } catch {
    // A title is cosmetic: never break a turn over it.
  }
}

export const register: Register = on => {
  const s: State = { isBoss: false, platform: 'posix' }

  on('session.start', async ($, e, next) => {
    $.clock.after(0, () => void apply($, s))
    // /boss changes the marker without a turn: re-apply within seconds of the role moving.
    $.clock.every(5000, () => {
      void (async () => {
        const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
        const now = isBossFile(await $.fs.read(`${home}/.claude/session-manager/boss.json`).catch(() => ''), await $.session.id())
        if (now !== s.isBoss && s.current) await apply($, s)
      })().catch(() => undefined)
    })

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const t = topicOf(typeof e.text === 'string' ? e.text : '')
    if (t && t !== s.topic) {
      s.topic = t
      $.clock.after(0, () => void apply($, s))
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (s.current) $.clock.after(0, () => void apply($, s))

    return next(e)
  })
}
