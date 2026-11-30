import type { EngineInterface, Register } from 'claude-code'

const TOOL = 'chat_link'

const GUIDE = `chat-links: whenever you list items that wait on the user ("waiting on you", open questions, things to decide, approve or supply), give each item a link to the message that holds its details. Call ${TOOL}({quote}) with a distinctive piece of text copied exactly from that message (a sentence or two, from the chat so far), and write the returned URL after the item as a markdown link: [#71](url). If the tool says no message holds the quote, quote a different piece; never invent a link. Do this per item, right before you write the list. For a decision, pass decision: true and quote the message holding its lettered options (the "A) ..." line), never one that only announces the work; write the options first, then link, and re-check a reused link before posting it again.`

const DESCRIPTION = "Returns a clickable link that opens this chat (rendered as a local web page) at the latest message containing the quote. Use it for every 'waiting on you' or open item, with a quote copied exactly from the message that holds that item's details."

const SCHEMA = {
  type: 'object',
  properties: {
    quote: { type: 'string', description: 'A distinctive piece of text (a sentence or two) copied exactly from the message to link to. Case and spacing are ignored.' },
    decision: { type: 'boolean', description: 'true when the link is for a waiting-on-you decision: the target must hold its lettered options.' },
  },
  required: ['quote'],
}

const slash = (p: string) => p.replaceAll('\\', '/')

export function scriptArgv(root: string, home: string, session: string, quote: string, decision = false): string[] {
  return ['node', `${slash(root)}/bin/chat-links.mjs`, 'link', '--quote', quote, '--out', `${slash(home)}/.claude/chat-links`, '--session', session, '--home', slash(home), ...(decision ? ['--decision'] : [])]
}

// What the tool says for the CLI's one JSON line.
export function toolText(stdout: string): string {
  try {
    const r = JSON.parse(stdout.trim().split('\n').pop() ?? '') as { ok: boolean; url?: string; error?: string }
    if (r.ok && r.url) return `${r.url}\n(Ctrl+click it, or paste it in a browser. The page opens at the message and highlights it.)`

    return `No link: ${r.error ?? 'unknown error'}`
  } catch {
    return `No link: the renderer gave no answer (${stdout.trim().slice(0, 200) || 'empty output'}).`
  }
}

// Plain "node" first, then this process's own node (when the handler runs in node), then common install paths.
export function nodeCandidates(execPath: string = (globalThis as { process?: { execPath?: string } }).process?.execPath ?? ''): string[] {
  const own = /(^|[\\/])node(\.exe)?$/i.test(execPath) ? [slash(execPath)] : []

  return [...new Set(['node', ...own, '/opt/homebrew/bin/node', '/usr/local/bin/node'])]
}

async function setupTool($: EngineInterface) {
  await $.tool.register({ name: TOOL, description: DESCRIPTION, isDeferred: false, inputSchema: SCHEMA })
}

export const register: Register = on => {
  let registered = false
  on('session.start', async ($, e, next) => {
    registered = true
    await setupTool($)

    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    // After a plugin reload this module never saw session.start; a tool registered by the replaced module has no handler here.
    if (!registered) {
      registered = true
      await setupTool($).catch(() => undefined)
    }
    const composed = await next(e)

    return { sections: [...composed.sections, { id: 'chat-links:guide', text: GUIDE, scope: 'session' }] }
  })

  on('tool.call', { tool: `mcp__chat-links__${TOOL}` }, async ($, e) => {
    const quote = String(e.quote ?? '').trim()
    if (!quote) return { result: 'No link: give a quote copied from the message to link to.' }
    const home = slash((await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? '.')
    // A throw here reads as "no tool.call hook answered"; a session without node on PATH (scheduler runs, #277) must say so instead.
    const argv = scriptArgv($.plugin.root, home, await $.session.id(), quote, e.decision === true)
    let lastErr: unknown
    for (const node of nodeCandidates()) {
      try {
        const run = await $.process.run([node, ...argv.slice(1)], { cwd: home, timeoutMs: 60000 })

        return { result: toolText(run.stdout || run.stderr) }
      } catch (err) {
        lastErr = err
      }
    }
    const path = (await $.env.get('PATH')) ?? ''

    return { result: `chat_link could not start node (PATH=${path}): ${String((lastErr as Error)?.message ?? lastErr).slice(0, 200)}. The chat link was not made.` }

  })
}
