#!/usr/bin/env node
// nest: open a visible child Claude session in a new terminal tab; it reports back with SendMessage.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const MAX_DEPTH = 3;
export const MAX_CHILDREN = 4;
// Children start only in bypassPermissions (owner rule; matches the bypass-only plugin in the owner's personal marketplace, #2009/#2018).
export const MODE = 'bypassPermissions';
const PENDING_MS = 60000;
const self = fileURLToPath(import.meta.url);
// NEST_HOME is for tests only.
const claudeDir = (env) => (env.NEST_HOME ? path.join(env.NEST_HOME, '.claude') : env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'));

export const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// One name rule for child and parent: both become path parts and command-line values.
export function checkName(n, what) {
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(n || '') || /^\.+$/.test(n)) throw new Error(`${what} name must match [A-Za-z0-9._-]{1,40} and not be only dots${what === 'parent' ? '; pass --parent <simple-name> or rename the session' : ''}`);
  return n;
}

export function parentName(env, flag) {
  if (flag) return flag;
  if (env.NEST_NAME) return env.NEST_NAME;
  if (env.CLAUDE_PID) return readJson(path.join(claudeDir(env), 'sessions', `${env.CLAUDE_PID}.json`))?.name || null;
  return null;
}

// Pid file: plain runner pid (old) or {"runner":N,"claude":N,"pending":ms,"closing":true}.
export function readPids(file) {
  const t = fs.readFileSync(file, 'utf8').trim();
  try { const j = JSON.parse(t); return typeof j === 'number' ? { runner: j } : j; } catch { return {}; }
}
// Write-then-rename so a reader never sees a half-written file.
const writePid = (file, o) => { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(o)); fs.renameSync(tmp, file); };

// { ppid, args } of a pid; null when dead; undefined when alive but the query failed (then keep, do not guess). A bare pid is never trusted: pids get reused.
export function procInfo(pid, platform = process.platform) {
  if (!Number.isInteger(pid) || pid <= 0 || !isAlive(pid)) return null;
  const r = platform === 'win32'
    ? spawnSync('powershell', ['-NoProfile', '-Command', `$p=Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}'; if($p){"$($p.ParentProcessId) $($p.CommandLine)"}`], { encoding: 'utf8' })
    : spawnSync('ps', ['-o', 'ppid=,args=', '-p', String(pid)], { encoding: 'utf8' });
  const m = /^\s*(\d+)\s+([\s\S]*)$/.exec(r.stdout || '');
  return m ? { ppid: Number(m[1]), args: m[2].trim() } : undefined;
}
const named = (args, name) => new RegExp(`--name "?${name.replace(/\./g, '\\.')}"?(\\s|$)`).test(args);
// The runner pid is really `node nest.mjs --run --name <child>`.
export function isRunner(pid, name, info = procInfo) {
  const a = info(pid)?.args || '';
  return /node/i.test(a) && a.includes('nest.mjs') && /(^|\s)--run(\s|$)/.test(a) && named(a, name);
}
// The claude pid is a child of that runner, or carries --name <child> itself.
export function isClaude(pid, runner, name, info = procInfo) {
  const i = info(pid);
  return !!i && /claude/i.test(i.args) && (i.ppid === runner || named(i.args, name));
}
const young = (p) => p.pending && Date.now() - p.pending < PENDING_MS;

// Live children of a parent; pid files that fail the check are deleted.
export function liveChildren(env, parent, info = procInfo) {
  const dir = path.join(claudeDir(env), 'nest', parent);
  const live = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.pid')) : []) {
    const name = f.replace(/\.pid$/, '');
    const p = readPids(path.join(dir, f));
    const i = p.pending ? null : info(p.runner);
    if (young(p) || (!p.pending && (i === undefined || isRunner(p.runner, name, () => i)))) live.push(name); // undefined: alive but unreadable, keep
    else fs.unlinkSync(path.join(dir, f));
  }
  return live;
}

export function sessionNames(env) {
  const dir = path.join(claudeDir(env), 'sessions');
  return (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .map((f) => readJson(path.join(dir, f)))
    .filter((s) => s?.name && isAlive(s.pid)).map((s) => s.name);
}

// Reserves <name>.pid (flag wx: the first launcher wins) and returns { depth, parent, pidFile }, or throws.
export function validate({ env, name, brief, mode, parent, info = procInfo }) {
  const depth = Number(env.NEST_DEPTH || 0);
  if (depth + 1 > MAX_DEPTH) throw new Error(`depth limit: this session is at depth ${depth}, the most is ${MAX_DEPTH}`);
  const p = parentName(env, parent);
  if (!p) throw new Error('cannot tell the parent session name; pass --parent <name>');
  if (mode && mode !== MODE) throw new Error(`nest starts children only in ${MODE}; drop --mode ${mode}`);
  checkName(p, 'parent');
  checkName(name, 'child');
  if (name === 'close') throw new Error('"close" is the nest subcommand; pick another child name');
  if (!brief || !fs.existsSync(brief)) throw new Error(`brief file not found: ${brief}`);
  liveChildren(env, p, info); // drops stale files so a dead child's name is free
  if (sessionNames(env).includes(name)) throw new Error(`a live session named "${name}" exists`);
  const dir = path.join(claudeDir(env), 'nest', p);
  const pidFile = path.join(dir, `${name}.pid`);
  fs.mkdirSync(dir, { recursive: true });
  try { fs.writeFileSync(pidFile, JSON.stringify({ runner: process.pid, pending: Date.now() }), { flag: 'wx' }); } catch { throw new Error(`a live child named "${name}" of "${p}" exists`); }
  const kids = liveChildren(env, p, info).filter((k) => k !== name);
  if (kids.length >= MAX_CHILDREN) { fs.unlinkSync(pidFile); throw new Error(`"${p}" already has ${MAX_CHILDREN} live children (${kids.join(', ')})`); }
  return { depth: depth + 1, parent: p, pidFile };
}

// The argv that opens a visible tab, or null when no visible terminal is known.
export function tabArgv({ platform, env, cwd, node, args, name }) {
  const run = [node, self, '--run', ...args];
  // wt.exe splits its command line at ";", so no argument may hold one.
  const wt = (a) => { if (a.some((x) => String(x).includes(';'))) throw new Error('wt.exe cannot take ";" in a tab argument (it splits there); use a path, name and distro without ";"'); return a; };
  if (env.TMUX) return ['tmux', 'new-window', '-n', name, '-c', cwd, ...run];
  if (platform === 'win32') return wt(['wt.exe', '-w', '0', 'new-tab', '--title', name, '-d', cwd, ...run]);
  if (platform === 'darwin') {
    const q = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
    const sh = `cd ${q(cwd)} && ${run.map(q).join(' ')}`;
    return ['osascript', '-e', `tell application "Terminal" to do script "${sh.replace(/[\\"]/g, '\\$&')}"`];
  }
  if (env.WSL_DISTRO_NAME) return wt(['wt.exe', '-w', '0', 'new-tab', '--title', name, 'wsl.exe', '-d', env.WSL_DISTRO_NAME, '--cd', cwd, '--exec', ...run]);
  if (platform === 'linux') return ['gnome-terminal', '--tab', '--title', name, `--working-directory=${cwd}`, '--', ...run];
  return null;
}

// Per-session vars that stop a claude from registering as its own peer; config and auth vars stay.
const SESSION_VAR = /^(CLAUDECODE|CLAUDE_PID|CLAUDE_STATUS_SESSION|CLAUDE_AGENT_SDK_.*|CLAUDE_CODE_(CHILD_SESSION|CHILD_NOTES_DIR|ENTRYPOINT|EXECPATH|HOST_SESSION_ID|MESSAGING_.*|SESSION_.*|SDK_.*))$/;
// Child env: the session vars dropped, plus the NEST_* three.
// claude's and node's folders go first on PATH: a wsl.exe tab has a non-login PATH without them.
export function runnerEnv(env, { name, parent, depth, claude }, node = process.execPath, platform = process.platform) {
  const out = { ...env };
  for (const k of Object.keys(out)) if (SESSION_VAR.test(k)) delete out[k];
  if (platform !== 'win32') {
    const dirs = [claude && path.dirname(claude), path.dirname(node)].filter((d) => d && d !== '.');
    out.PATH = [...new Set([...dirs, ...(out.PATH || '').split(':').filter(Boolean)])].join(':');
  }
  return { ...out, NEST_NAME: name, NEST_PARENT: parent, NEST_DEPTH: String(depth), ...(claude ? { NEST_CLAUDE: claude } : {}) };
}

export const prompt = ({ name, depth, parent, brief }) =>
  `You are nest child "${name}" (depth ${depth} of ${MAX_DEPTH}) of session "${parent}". Read and follow "${brief}". When done, or if you are blocked, use SendMessage to send your result to "${parent}" in a few lines, then end your turn (your parent closes you after reading it). You may open your own children with nest.`;

// Absolute path of claude, found where PATH is right (a wsl.exe tab has a non-login PATH).
export function resolveClaude(env, platform, run = spawnSync) {
  if (env.NEST_CLAUDE) return env.NEST_CLAUDE;
  const r = platform === 'win32' ? run('where', ['claude'], { encoding: 'utf8' }) : run('sh', ['-c', 'command -v claude'], { encoding: 'utf8' });
  const lines = (r.stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const p = platform === 'win32' ? lines.find((l) => /\.exe$/i.test(l)) : lines[0]; // a .cmd/.ps1 shim cannot be spawned without a shell
  if (!p) throw new Error(`cannot find ${platform === 'win32' ? 'claude.exe' : 'claude'} on PATH; set NEST_CLAUDE=<absolute path>`);
  return p;
}

// Runner args after --run.
export const childArgs = ({ name, parent, depth, brief, model, claude, home }) =>
  ['--name', name, '--parent', parent, '--home', home, '--depth', String(depth), '--brief', brief, '--claude', claude, ...(model ? ['--model', model] : [])];

// What the runner executes.
export const claudeCmd = (o) => ({
  cmd: /\.m?js$/.test(o.claude || '') ? process.execPath : o.claude || 'claude', // a .js claude is a test fake or wrapper
  args: [...(/\.m?js$/.test(o.claude || '') ? [o.claude] : []), '--name', o.name, '--permission-mode', MODE, ...(o.model ? ['--model', o.model] : []), prompt(o)],
});

// Stop a finished child. A pid is killed only after its command line proves it is ours; a stale file is deleted instead.
export function closeChild(env, parent, name, platform = process.platform, info = procInfo) {
  checkName(parent, 'parent');
  checkName(name, 'child');
  const file = path.join(claudeDir(env), 'nest', parent, `${name}.pid`);
  const none = new Error(`no live child "${name}" of "${parent}"`);
  if (!fs.existsSync(file)) throw none;
  const p = readPids(file);
  if (young(p)) throw new Error(`child "${name}" is still starting; try again in a few seconds`);
  if (!p.pending && (info(p.runner) === undefined || (p.claude && info(p.claude) === undefined))) throw new Error(`cannot inspect the processes of "${name}" right now; try again (if this keeps failing, delete ${file} by hand)`);
  const runnerOk = !p.pending && isRunner(p.runner, name, info);
  const claudeOk = !p.pending && !!p.claude && isClaude(p.claude, p.runner, name, info);
  if (!runnerOk && !claudeOk) { fs.unlinkSync(file); throw none; }
  if (runnerOk) try { writePid(file, { ...p, closing: true }); } catch {} // the runner then exits without its failure wait; a failed write only costs that wait
  const stop = (pid) => { if (platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']); else { try { process.kill(pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; } } };
  if (claudeOk && isAlive(p.claude)) stop(p.claude);
  if (runnerOk && isAlive(p.runner)) stop(p.runner);
  try { fs.unlinkSync(file); } catch {}
}

export function parseArgs(argv) {
  const o = { _: [] };
  const valued = ['model', 'mode', 'parent', 'name', 'depth', 'brief', 'claude', 'home'];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) o._.push(a);
    else if (valued.includes(a.slice(2))) o[a.slice(2)] = argv[++i];
    else o[a.slice(2)] = true;
  }
  return o;
}

function runner(o, env) {
  checkName(o.name, 'child');
  checkName(o.parent, 'parent');
  const dir = path.join(o.home || claudeDir(env), 'nest', o.parent); // the launcher's dir, not this tab's env
  const pidFile = path.join(dir, `${o.name}.pid`);
  const cleanup = () => { try { fs.unlinkSync(pidFile); } catch {} };
  fs.mkdirSync(dir, { recursive: true });
  const put = (x) => { try { writePid(pidFile, x); } catch (e) { console.error(`nest: could not write ${pidFile}: ${e.message}`); } }; // a failed write must not kill the runner
  put({ runner: process.pid });
  process.on('exit', cleanup);
  const { cmd, args } = claudeCmd(o);
  const c = spawn(cmd, args, { stdio: 'inherit', env: runnerEnv(env, o) });
  // A stopped runner takes its claude with it, even when the pid file lacks the claude pid.
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { try { c.kill(); } catch {} process.exit(130); });
  if (c.pid) put({ runner: process.pid, claude: c.pid });
  const done = (code, why) => {
    let closing = false;
    try { closing = !!readPids(pidFile).closing; } catch {}
    if (!why || closing) process.exit(code);
    console.error(`nest: child failed: ${why}`);
    setTimeout(() => process.exit(code), 30000); // keep the tab readable; signals still run
  };
  c.on('error', (e) => done(1, e.message));
  c.on('exit', (code, sig) => done(code ?? 1, code ? `claude exited with ${code}` : sig ? `claude was stopped by ${sig}` : ''));
}

// Inside the Claude desktop app, children are app sessions (start_session), so closing the app closes them; terminal tabs would outlive it (owner, #2006).
export const inDesktopApp = (env) => env.CLAUDE_CODE_ENTRYPOINT === 'claude-desktop' || !!env.CLAUDE_CODE_DESKTOP_APP_VERSION;
export const APP_REFUSAL = 'inside the Claude desktop app nest does not open terminal tabs: start the child with start_session (permission mode bypassPermissions, wake_when_done) so it lives and closes with the app. nest is only for CLI sessions with no app, e.g. over ssh.';

export function main(argv, env = process.env, platform = process.platform) {
  const o = parseArgs(argv);
  if (o.run) { runner(o, env); return undefined; }
  const [name, briefArg] = o._;
  let pidFile;
  try {
    if (name === 'close') {
      const p = parentName(env, o.parent);
      if (!p || !briefArg) throw new Error('usage: nest close <child-name> [--parent <name>]');
      closeChild(env, p, briefArg, platform);
      console.log(`nest: closed ${briefArg}`);
      return 0;
    }
    if (inDesktopApp(env)) throw new Error(APP_REFUSAL);
    const brief = briefArg && path.resolve(briefArg);
    const v = validate({ env, name, brief, mode: o.mode, parent: o.parent });
    pidFile = v.pidFile;
    const args = childArgs({ name, parent: v.parent, depth: v.depth, brief, model: o.model, claude: resolveClaude(env, platform), home: claudeDir(env) });
    const argvOut = tabArgv({ platform, env, cwd: process.cwd(), node: process.execPath, args, name });
    if (!argvOut) throw new Error('no visible terminal found (need Windows Terminal, tmux, Terminal.app or gnome-terminal); nest never runs headless');
    if (o['dry-run']) { fs.unlinkSync(pidFile); console.log(JSON.stringify(argvOut)); return 0; }
    const t = spawnSync(argvOut[0], argvOut.slice(1), { encoding: 'utf8' });
    if (t.error || t.status) throw new Error(`could not open a tab: ${t.error ? t.error.message : (t.stderr || `exit ${t.status}`).trim()}`);
    console.log(`nest: opened ${name} (depth ${v.depth}) - it will SendMessage ${v.parent} when done`);
    return 0;
  } catch (e) {
    if (pidFile) try { fs.unlinkSync(pidFile); } catch {}
    console.error(`nest: ${e.message}`);
    return 2;
  }
}

// realpath: /tmp on macOS and plugin installs can be symlinks, which would skip main silently.
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
if (process.argv[1] && real(self) === real(process.argv[1])) process.exitCode = main(process.argv.slice(2));
