import { expect, test } from 'claude-code/testing'
import { fileUrl, findQuote, findTranscript, lineToMessage, linkWith, markdown, MAX_TEXT, parseTranscript, redirectPage, renderPage } from '../bin/render-core.mjs'
import { nodeCandidates, scriptArgv, toolText } from './register.ts'

const user = (text: string, extra: object = {}) => JSON.stringify({ type: 'user', message: { role: 'user', content: text }, timestamp: '2026-10-15T01:02:03Z', ...extra })
const asst = (...blocks: object[]) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: blocks } })
const raw = [
  user('hello there'),
  JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'HUGE OUTPUT' }] } }),
  asst({ type: 'text', text: 'The secrets for #949 are: A and B <script>alert(1)</script>' }, { type: 'tool_use', name: 'Bash', input: { command: 'ls -la' } }),
  user('<system-reminder>noise</system-reminder>ok thanks'),
  user('meta', { isMeta: true }),
  JSON.stringify({ type: 'attachment' }),
  'not json',
  asst({ type: 'text', text: 'Later: the secrets for #949 again' }),
].join('\n')

test('parse keeps people-readable messages only', () => {
  const m = parseTranscript(raw)
  expect(m.map((x: any) => x.role)).toEqual(['user', 'assistant', 'user', 'assistant'])
  expect(m[1].tools).toEqual(['Bash: ls -la'])
  expect(m[2].text).toBe('ok thanks')
  expect(JSON.stringify(m)).not.toContain('HUGE OUTPUT')
})

test('sidechain and bad lines are skipped', () => {
  expect(lineToMessage(user('x', { isSidechain: true }))).toBeNull()
  expect(lineToMessage('{oops')).toBeNull()
})

test('findQuote gives the latest match, ignoring case and spacing', () => {
  const m = parseTranscript(raw)
  expect(findQuote(m, 'THE  secrets\nfor #949')).toBe(3)
  expect(findQuote(m, 'secrets for #949 are')).toBe(1)
  expect(findQuote(m, 'nothing like this')).toBe(-1)
  expect(findQuote(m, '   ')).toBe(-1)
  expect(findQuote([{ text: '- **Why it happened:** the `CI` wait' }], 'Why it happened: the CI wait')).toBe(0)
})

test('page escapes text, anchors every message and caps long ones', () => {
  const m = parseTranscript(raw)
  m.push({ role: 'assistant', text: 'x'.repeat(MAX_TEXT + 500), tools: [], at: '' })
  const html = renderPage(m)
  expect(html).not.toContain('<script>alert(1)')
  expect(html).toContain('&lt;script&gt;alert(1)')
  for (let i = 0; i < m.length; i++) expect(html).toContain(`id="m${i}"`)
  expect(html).toContain('500 more characters')
  expect(html).not.toContain('x'.repeat(MAX_TEXT + 1))
})

test('markdown: fences, code, bold, links, no raw html', () => {
  const h = markdown('a **b** `c` <i>\n```js\nx<y\n```\nsee https://e.com/a')
  expect(h).toContain('<b>b</b>')
  expect(h).toContain('<code>c</code>')
  expect(h).toContain('&lt;i&gt;')
  expect(h).toContain('<pre>x&lt;y\n</pre>')
  expect(h).toContain('<a href="https://e.com/a"')
})

test('redirect keeps the fragment and file urls use forward slashes', () => {
  const url = fileUrl('C:\\Users\\Me Me\\a.html') + '#m3'
  expect(url).toBe('file:///C:/Users/Me%20Me/a.html#m3')
  const r = redirectPage(url)
  expect(r).toContain('#m3')
  expect(r).toContain('http-equiv="refresh"')
})

const memIo = (files: Map<string, string>) => ({
  read: (p: string) => files.get(p) ?? '',
  write: (p: string, t: string) => void files.set(p, t),
  stat: (p: string) => (files.has(p) ? { size: files.get(p)!.length, mtimeMs: 1 } : null),
  list: (d: string) => [...new Set([...files.keys()].filter(k => k.startsWith(`${d}/`)).map(k => k.slice(d.length + 1).split('/')[0]!))],
  mkdir: () => undefined,
})

test('link writes page and redirect, re-renders only when the transcript grew', () => {
  const files = new Map([['/h/abc.jsonl', raw]])
  const io = memIo(files)
  const r = linkWith(io, { transcript: '/h/abc.jsonl', quote: 'secrets for #949 are', out: '/o' })
  expect(r.ok).toBe(true)
  expect(r.index).toBe(1)
  expect(files.get('/o/abc-m1.html')).toContain('abc.html#m1')
  expect(files.get('/o/abc.html')).toContain('id="m1"')
  expect(linkWith(io, { transcript: '/h/abc.jsonl', quote: 'zzz', out: '/o' }).ok).toBe(false)
  files.set('/h/abc.jsonl', `${raw}
${user('brand new line')}`)
  expect(linkWith(io, { transcript: '/h/abc.jsonl', quote: 'brand new', out: '/o' }).index).toBe(4)
  expect(files.get('/o/abc.html')).toContain('brand new line')
})

test('a decision link needs a message holding lettered options', () => {
  const opts = `${raw}
${user('Decision for you:\nA) ship it\nB) wait')}
${user('I will write the decision options soon')}`
  const io = memIo(new Map([['/h/abc.jsonl', opts]]))
  const bad = linkWith(io, { transcript: '/h/abc.jsonl', quote: 'write the decision options', out: '/o', decision: true })
  expect(bad.ok).toBe(false)
  expect(bad.error).toContain('lettered options')
  expect(linkWith(io, { transcript: '/h/abc.jsonl', quote: 'B) wait', out: '/o', decision: true }).ok).toBe(true)
  expect(linkWith(io, { transcript: '/h/abc.jsonl', quote: 'write the decision options', out: '/o' }).ok).toBe(true)
})

test('findTranscript locates a session id under any project folder', () => {
  const io = memIo(new Map([['/h/.claude/projects/C--x/s1.jsonl', raw]]))
  expect(findTranscript(io, '/h', 's1')).toBe('/h/.claude/projects/C--x/s1.jsonl')
  expect(findTranscript(io, '/h', 'nope')).toBeNull()
})

test('toolText and argv', () => {
  expect(toolText('{"ok":true,"url":"file:///a#m1"}\n')).toContain('file:///a#m1')
  expect(toolText('{"ok":false,"error":"No message"}')).toBe('No link: No message')
  expect(toolText('garbage')).toContain('No link')
  const a = scriptArgv('C:\\p', 'C:\\Users\\Me', 'sid', 'q q')
  expect(a).toContain('C:/p/bin/chat-links.mjs')
  expect(a).toContain('C:/Users/Me/.claude/chat-links')
  expect(a).not.toContain('--decision')
  expect(scriptArgv('C:\\p', 'C:\\Users\\Me', 'sid', 'q', true)).toContain('--decision')
})

test('the tool runs the script and reports its link', async ($, on) => {
  const o = on as unknown as (ev: string, h: (_$: unknown, e: any) => unknown) => void
  o('session.id', () => ({ value: 'sid' }))
  o('env.get', () => ({ value: 'C:/Users/Me' }))
  o('process.run', () => ({ value: { exitCode: 0, stdout: '{"ok":true,"url":"file:///x#m2"}\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__chat-links__chat_link', quote: 'hello' }))).toContain('file:///x#m2')
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__chat-links__chat_link', quote: ' ' }))).toContain('No link')
})

test('node starts in the home folder, so a deleted session folder cannot make the spawn fail with ENOENT', async ($, on) => {
  const o = on as unknown as (ev: string, h: (_$: unknown, e: any) => unknown) => void
  const seen: unknown[] = []
  o('session.id', () => ({ value: 'sid' }))
  o('env.get', () => ({ value: 'C:/Users/Me' }))
  o('process.run', (_$: unknown, e: any) => { seen.push(e.init.cwd); return { value: { exitCode: 0, stdout: '{"ok":true,"url":"file:///x#m2"}\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } })
  await $.tool.call({ tool: 'mcp__chat-links__chat_link', quote: 'hello' })
  expect(seen).toEqual(['C:/Users/Me'])
})

test('a failed node spawn is reported plainly', async ($, on) => {
  const o = on as unknown as (ev: string, h: (_$: unknown, e: any) => unknown) => void
  o('session.id', () => ({ value: 'sid' }))
  o('env.get', () => ({ value: 'C:/Users/Me' }))
  o('process.run', () => { throw new Error('spawn node ENOENT') })
  expect(JSON.stringify(await $.tool.call({ tool: 'mcp__chat-links__chat_link', quote: 'hello' }))).toContain('could not start node')
})

test('after a plugin reload (no session.start) the tool is registered on the first prompt, once', async ($, on) => {
  const names: string[] = []
  on('tool.register', (_$, e) => { names.push((e as { name: string }).name); return { value: undefined } as never })
  on('prompt.compose', () => ({ sections: [] }))
  const args = { model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: [], tools: [], outputStyle: null, traits: [] }
  await $.prompt.compose(args)
  await $.prompt.compose(args)
  expect(names).toEqual(['chat_link'])
})

const narrSig = btoa('xx narration xx')
const entry = (content: unknown, extra = {}) => JSON.stringify({ type: 'assistant', message: { content }, ...extra })

test('compaction summaries are not messages, so quotes land on the real one', () => {
  const m = parseTranscript(
    [entry([{ type: 'text', text: 'safe to stop the workers' }]), JSON.stringify({ type: 'user', isCompactSummary: true, message: { content: 'Summary: you said safe to stop' } })].join('\n')
  )
  expect(m.length).toBe(1)
  expect(findQuote(m, 'safe to stop')).toBe(0)
})

test('visible narration (thinking block with text and narration signature) is indexed; hidden reasoning is not', () => {
  const m = parseTranscript(
    [
      entry([{ type: 'thinking', thinking: 'There are 7 leftover sessions', signature: narrSig }, { type: 'tool_use', name: 'Bash', input: { command: 'ls' } }]),
      entry([{ type: 'thinking', thinking: '', signature: btoa('opaque') }, { type: 'text', text: 'done' }]),
      entry([{ type: 'thinking', thinking: 'secret reasoning', signature: btoa('opaque') }])
    ].join('\n')
  )
  expect(m.length).toBe(2)
  expect(m[0].text).toBe('There are 7 leftover sessions')
  expect(m[1].text).toBe('done')
})

test('nodeCandidates: node first, own execPath only when it is node, then common paths', () => {
  expect(nodeCandidates('C:\\Program Files\\nodejs\\node.exe')).toEqual(['node', 'C:/Program Files/nodejs/node.exe', '/opt/homebrew/bin/node', '/usr/local/bin/node'])
  expect(nodeCandidates('/usr/bin/bun')).toEqual(['node', '/opt/homebrew/bin/node', '/usr/local/bin/node'])
})
