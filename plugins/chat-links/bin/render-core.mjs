// chat-links core: reads a Claude Code transcript (.jsonl) into plain messages, renders them to one
// light HTML page with an anchor per message, and finds the message that holds a quote. No runtime
// dependencies, so the plugin tests and the CLI (chat-links.mjs) load it the same way.

// Per message: text past this is cut on the page (the quote search still sees all of it).
export const MAX_TEXT = 20000
// A tool call is one line on the page.
export const MAX_TOOL_LINE = 160

const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g
const TAGGED = /<(local-command-[a-z-]+|command-[a-z-]+|task-notification|user-prompt-submit-hook)>[\s\S]*?<\/\1>/g

const clean = text => text.replace(REMINDER, '').replace(TAGGED, '').trim()

function toolLine(block) {
  const input = block.input && typeof block.input === 'object' ? block.input : {}
  const arg = input.command ?? input.file_path ?? input.path ?? input.pattern ?? input.description ?? input.url ?? input.query ?? ''
  const text = `${block.name}${arg ? `: ${String(arg).replace(/\s+/g, ' ')}` : ''}`

  return text.length > MAX_TOOL_LINE ? `${text.slice(0, MAX_TOOL_LINE)}…` : text
}

// Text the assistant writes before a tool call is stored as a "thinking" block, not "text". Real hidden
// reasoning has an empty "thinking" string (only the signature is kept); narration carries its text and a
// signature that decodes to a string containing "narration". Both must hold, so reasoning is never indexed.
function isNarration(b) {
  if (b?.type !== 'thinking' || typeof b.thinking !== 'string' || !b.thinking.trim()) return false
  try {
    return atob(String(b.signature ?? '')).includes('narration')
  } catch {
    return false
  }
}

// One transcript line to { role, text, tools } or null when there is nothing a person would read.
export function lineToMessage(line) {
  let entry
  try {
    entry = JSON.parse(line)
  } catch {
    return null
  }
  if (!entry || entry.isSidechain || entry.isMeta || entry.isCompactSummary) return null
  if (entry.type !== 'user' && entry.type !== 'assistant') return null
  const content = entry.message?.content
  const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []
  const texts = []
  const tools = []
  for (const b of blocks) {
    if (b?.type === 'text' && typeof b.text === 'string') texts.push(b.text)
    else if (isNarration(b)) texts.push(b.thinking)
    else if (b?.type === 'tool_use') tools.push(toolLine(b))
  }
  const text = clean(texts.join('\n\n'))
  if (!text && tools.length === 0) return null

  return { role: entry.type, text, tools, at: entry.timestamp ?? '' }
}

export function parseTranscript(raw) {
  const messages = []
  for (const line of raw.split('\n')) {
    if (!line.startsWith('{')) continue
    const m = lineToMessage(line)
    if (m) messages.push(m)
  }

  return messages
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Escaped first, so the markup below is the only HTML on the page: fences, inline code, bold, bare links.
export function markdown(text) {
  const parts = esc(text).split(/```[^\n]*\n?([\s\S]*?)```/g)

  return parts
    .map((p, i) =>
      i % 2 === 1
        ? `<pre>${p}</pre>`
        : p
            .replace(/`([^`\n]+)`/g, '<code>$1</code>')
            .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
            .replace(/\bhttps?:\/\/[^\s<)]+/g, u => `<a href="${u}" rel="noreferrer">${u}</a>`),
    )
    .join('')
}

export const anchor = i => `m${i}`

const CSS = `:root{color-scheme:light dark;--bg:#fff;--fg:#1f2328;--card:#f6f8fa;--you:#ddf4ff;--hi:#fff8c5;--mut:#656d76}
@media(prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--card:#161b22;--you:#10243d;--hi:#4d3b00;--mut:#8b949e}}
body{background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;max-width:900px;margin:0 auto;padding:16px}
.m{background:var(--card);border-radius:8px;padding:8px 12px;margin:8px 0;white-space:pre-wrap;word-wrap:break-word;content-visibility:auto;contain-intrinsic-size:auto 120px}
.m.user{background:var(--you)}.m:target,.m.hit{background:var(--hi);outline:2px solid #d4a72c}
.r{font-size:12px;color:var(--mut);margin-bottom:4px}.r a{color:inherit}
.t{font:12px ui-monospace,monospace;color:var(--mut);white-space:normal}
pre{background:rgba(127,127,127,.15);padding:8px;border-radius:6px;overflow:auto;white-space:pre}code{font-family:ui-monospace,monospace}
.cut{color:var(--mut);font-style:italic}`

// The whole page. Messages sit in one block each with id m<n>; content-visibility keeps a long chat cheap to open.
export function renderPage(messages, { title = 'Chat' } = {}) {
  const body = messages
    .map((m, i) => {
      const cut = m.text.length > MAX_TEXT
      const text = cut ? m.text.slice(0, MAX_TEXT) : m.text
      const tools = m.tools.length ? `<div class="t">${m.tools.map(t => `🔧 ${esc(t)}`).join('<br>')}</div>` : ''
      const label = m.role === 'user' ? 'You' : 'Claude'

      return `<div class="m ${m.role}" id="${anchor(i)}"><div class="r"><a href="#${anchor(i)}">${label}</a>${m.at ? ` · ${esc(m.at.replace('T', ' ').slice(0, 19))}` : ''}</div>${markdown(text)}${cut ? `<div class="cut">… cut, ${m.text.length - MAX_TEXT} more characters</div>` : ''}${tools}</div>`
    })
    .join('\n')

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>${CSS}</style></head><body>${body}<script>var h=location.hash.slice(1);if(h){var e=document.getElementById(h);if(e){e.classList.add('hit');e.scrollIntoView()}}</script></body></html>`
}

// Markdown marks are dropped on both sides: Claude quotes the text as it reads on screen, the transcript holds the marks.
const norm = s => s.toLowerCase().replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim()

// Index of the latest message whose text holds the quote (case and spacing ignored), or -1.
export function findQuote(messages, quote) {
  const q = norm(quote)
  if (!q) return -1
  for (let i = messages.length - 1; i >= 0; i--) if (norm(messages[i].text).includes(q)) return i

  return -1
}

// The redirect page: a plain link plus an immediate jump, since Windows drops #fragments on file:// URLs it opens.
export function redirectPage(targetUrl) {
  const u = esc(targetUrl)

  return `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${u}"><title>Opening chat…</title><a href="${u}">Open the chat at the message</a><script>location.replace(${JSON.stringify(targetUrl)})</script>`
}

export const fileUrl = path => `file:///${path.replaceAll('\\', '/').replace(/^\/+/, '').replace(/ /g, '%20')}`

const join = (...p) => p.join('/').replace(/\/+/g, '/')
const baseName = f => f.slice(f.lastIndexOf('/') + 1).replace(/\.jsonl$/, '')

// io: { read(path), write(path, text), stat(path) -> { size, mtimeMs } | null, list(dir) -> names, mkdir(dir) }, so tests need no disk.
export function findTranscript(io, home, session) {
  const projects = join(home, '.claude', 'projects')
  let best = null
  for (const d of io.list(projects)) {
    const f = join(projects, d, `${session}.jsonl`)
    const st = io.stat(f)
    if (st && (!best || st.mtimeMs > best.at)) best = { f, at: st.mtimeMs }
  }

  return best?.f ?? null
}

// Renders the transcript (again only when it grew), finds the quote, writes the redirect file.
export function linkWith(io, { transcript, quote, out, decision }) {
  const t0 = Date.now()
  const messages = parseTranscript(io.read(transcript))
  const i = findQuote(messages, quote)
  if (i < 0) return { ok: false, error: `No message in this chat contains that quote (${messages.length} messages searched). Quote a longer or exact piece of the text.` }
  if (decision && !/^\s*(?:[-*]\s*)?\*{0,2}[A-D][).]/m.test(messages[i].text)) return { ok: false, error: 'No link: that message holds no lettered options (A) ..., B) ...). For a decision, write the options first, then quote the message that holds them.' }
  io.mkdir(out)
  const id = baseName(transcript)
  const page = join(out, `${id}.html`)
  const stamp = join(out, `${id}.size`)
  const size = String(io.stat(transcript).size)
  if (!io.stat(page) || !io.stat(stamp) || io.read(stamp) !== size) {
    io.write(page, renderPage(messages, { title: `Chat ${id.slice(0, 8)}` }))
    io.write(stamp, size)
  }
  const go = join(out, `${id}-${anchor(i)}.html`)
  io.write(go, redirectPage(`${fileUrl(page)}#${anchor(i)}`))

  return { ok: true, url: fileUrl(go), index: i, messages: messages.length, ms: Date.now() - t0 }
}
