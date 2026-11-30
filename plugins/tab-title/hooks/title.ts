export type Platform = 'windows' | 'posix'

const MAX_TOPIC = 40
const MAX_TITLE = 80

// Control characters (incl. ESC and BEL, which would end or break an OSC sequence) become spaces.
const stripControl = (s: string) => s.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim()

export function cut(s: string, max: number): string {
  const chars = [...s]

  return chars.length <= max ? s : `${chars.slice(0, max - 1).join('').trimEnd()}…`
}

// The folder name of a path of either slash style.
export function baseName(path: string): string {
  const parts = path.replace(/[\\/]+$/, '').split(/[\\/]/)

  return stripControl(parts[parts.length - 1] ?? '')
}

// The project: the git toplevel's folder name when known, else the working folder's. A worktree under
// `<repo>/.worktrees/<name>` still belongs to <repo>.
export function projectName(cwd: string, toplevel?: string): string {
  const norm = (p: string) => p.replace(/[\\]/g, '/').replace(/\/+$/, '')
  const m = /^(.*)\/\.worktrees\/[^/]+(\/.*)?$/.exec(norm(cwd))
  if (m?.[1]) return baseName(m[1]) || 'claude'
  const top = toplevel?.trim()

  return baseName(top || cwd) || 'claude'
}

// The topic from the prompt: first line of real text, no slash-command word, no markdown noise.
export function topicOf(prompt: string): string | undefined {
  const line = prompt.split(/\r?\n/).map(l => l.trim()).find(l => l && !l.startsWith('```'))
  if (!line || line.startsWith('/')) return undefined
  const text = stripControl(line.replace(/^[#>*\-\s]+/, '').replace(/[`*_]/g, '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' '))

  return text ? cut(text, MAX_TOPIC) : undefined
}

// The folder with the home folder as ~, slashes forward, never cut.
export function tildePath(dir: string, home?: string): string {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')
  const d = norm(dir)
  const h = home ? norm(home) : ''
  if (h && (d === h || d.startsWith(`${h}/`))) return stripControl(`~${d.slice(h.length)}`)

  return stripControl(d)
}

// `<project> · <folder>` is the fixed head and is never cut; only the topic after it gives way (cut to fit MAX_TITLE).
export function buildTitle(project: string, topic?: string, folder?: string): string {
  const p = stripControl(project) || 'claude'
  const head = folder && stripControl(folder) ? `${p} · ${stripControl(folder)}` : p
  const t = topic ? stripControl(topic) : ''
  if (!folder) return cut(t ? `${head} · ${t}` : head, MAX_TITLE)
  const room = MAX_TITLE - [...head].length - 3

  return t && room >= 8 ? `${head} · ${cut(t, room)}` : head
}

// The project's folder: the git toplevel (a worktree belongs to its repo), else the working folder.
export function projectDir(cwd: string, toplevel?: string): string {
  const norm = (p: string) => p.replace(/[\\]/g, '/').replace(/\/+$/, '')
  const m = /^(.*)\/\.worktrees\/[^/]+(\/.*)?$/.exec(norm(cwd))
  if (m?.[1]) return m[1]

  return norm(toplevel?.trim() || cwd)
}

export function platformOf(osEnv: string | undefined): Platform {
  return osEnv === 'Windows_NT' ? 'windows' : 'posix'
}

// The command that puts `title` on the tab. Windows: SetConsoleTitle through the shared console (ConPTY
// forwards it to Windows Terminal). macOS/Linux: OSC 0 straight to the controlling terminal, which Terminal.app
// and iTerm both honour; the title goes in as an argument, never into the script text.
export function setTitleArgv(platform: Platform, title: string): string[] {
  const clean = stripControl(title) || 'claude'
  if (platform === 'windows') {
    return ['powershell', '-NoProfile', '-NonInteractive', '-Command', `[Console]::Title = '${clean.replace(/'/g, "''")}'`]
  }

  // A hook has no controlling terminal on a Mac: walk up the parent processes to the claude process's tty.
  const script = 't=/dev/tty; if ! : > "$t" 2>/dev/null; then p=$PPID; t=; while [ "${p:-0}" -gt 1 ]; do n=$(ps -o tty= -p "$p" 2>/dev/null | tr -d " "); case "$n" in ""|"?"|"??") ;; *) t=/dev/$n; break;; esac; p=$(ps -o ppid= -p "$p" 2>/dev/null | tr -d " "); done; fi; [ -n "$t" ] && printf "\x1b]0;%s\x07" "$1" > "$t" 2>/dev/null; exit 0'

  return ['sh', '-c', script, 'sh', clean]
}

// Background workers and managed sub-sessions have no tab of their own.
export function isInteractive(env: { smParent?: string; childSession?: string }): boolean {
  return !env.smParent && !env.childSession
}

// The boss marker. session-manager keeps ~/.claude/session-manager/boss.json; this mod only reads it (no import between mods).
export const BOSS_PREFIX = '◆ BOSS'

export function isBossFile(text: string, sessionId: string): boolean {
  if (!sessionId) return false
  try {
    return (JSON.parse(text) as { sessionId?: unknown }).sessionId === sessionId
  } catch {
    return false
  }
}

export function withBoss(title: string, isBoss: boolean): string {
  return isBoss ? `${BOSS_PREFIX} · ${title}` : title
}
