import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MODE, childArgs, claudeCmd, resolveClaude, readPids, closeChild, validate, tabArgv, runnerEnv, parentName, liveChildren, isAlive, isRunner, isClaude, checkName, prompt, main, inDesktopApp } from '../nest.mjs';

const tmp = () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nest-test-'));
  fs.mkdirSync(path.join(home, '.claude', 'sessions'), { recursive: true });
  const brief = path.join(home, 'brief.md');
  fs.writeFileSync(brief, 'do it');
  return { home, brief, dir: path.join(home, '.claude', 'nest', 'dad') };
};
let n = 0;
// Fake process table: fake pids 1001.. are runners named a, b, c, d (1001 is "a", ...).
const RUN = (name) => ({ ppid: 1, args: `"C:\\node.exe" "C:\\x\\nest.mjs" --run --name ${name} --parent dad` });
const TABLE = { 1001: RUN('a'), 1002: RUN('b'), 1003: RUN('c'), 1004: RUN('d') };
const info = (pid) => TABLE[pid] ?? null;
const base = (t, extra = {}) => ({ env: { NEST_HOME: t.home, ...extra.env }, name: `kid${++n}`, brief: t.brief, parent: 'dad', info, ...extra });
const pidFile = (t, name, o) => { fs.mkdirSync(t.dir, { recursive: true }); fs.writeFileSync(path.join(t.dir, `${name}.pid`), typeof o === 'object' ? JSON.stringify(o) : String(o)); };
const DEAD = 2 ** 22 + 12345;

test('depth 3 refuses, depth 2 allows', () => {
  const t = tmp();
  assert.throws(() => validate(base(t, { env: { NEST_HOME: t.home, NEST_DEPTH: '3' } })), /depth limit/);
  assert.equal(validate(base(t, { env: { NEST_HOME: t.home, NEST_DEPTH: '2' } })).depth, 3);
});

test('mode: children start only in bypassPermissions; any other --mode refuses', () => {
  const t = tmp();
  assert.equal(MODE, 'bypassPermissions');
  for (const m of ['default', 'acceptEdits', 'plan', 'auto', 'dontAsk', 'yolo']) assert.throws(() => validate(base(t, { mode: m })), /only in bypassPermissions/);
  validate(base(t, { mode: MODE }));
  validate(base(t));
  const o = { name: 'kid', parent: 'dad', depth: 1, mode: 'plan', brief: '/b.md', claude: 'c' };
  const { args } = claudeCmd(o);
  assert.deepEqual(args.slice(args.indexOf('--permission-mode'), args.indexOf('--permission-mode') + 2), ['--permission-mode', 'bypassPermissions']);
  assert.equal(args.filter((a) => a === '--permission-mode').length, 1);
  assert.equal(childArgs(o).includes('--mode'), false);
});

test('parent name comes from the sessions file of CLAUDE_PID, in CLAUDE_CONFIG_DIR when set', () => {
  const t = tmp();
  fs.writeFileSync(path.join(t.home, '.claude', 'sessions', '777.json'), JSON.stringify({ pid: 777, name: 'boss' }));
  assert.equal(parentName({ NEST_HOME: t.home, CLAUDE_PID: '777' }), 'boss');
  assert.equal(parentName({ NEST_HOME: t.home }), null);
  assert.throws(() => validate(base(t, { parent: undefined })), /--parent/);
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'nest-cfg-'));
  fs.mkdirSync(path.join(cfg, 'sessions'));
  fs.writeFileSync(path.join(cfg, 'sessions', '8.json'), JSON.stringify({ pid: 8, name: 'cfgboss' }));
  assert.equal(parentName({ CLAUDE_CONFIG_DIR: cfg, CLAUDE_PID: '8' }), 'cfgboss');
});

test('names: one rule for child and parent; traversal and "close" refused', () => {
  const t = tmp();
  for (const bad of ['..', '.', '../x', 'a/b', 'a\\b', '', 'x'.repeat(41), 'a b']) assert.throws(() => checkName(bad, 'child'), /must match/);
  checkName('claude-sync-data-e4', 'parent');
  assert.throws(() => validate(base(t, { name: 'close' })), /subcommand/);
  assert.throws(() => validate(base(t, { name: '../evil' })), /child name/);
  assert.throws(() => validate(base(t, { parent: '../evil' })), /parent name/);
  const env = { NEST_HOME: t.home };
  assert.throws(() => closeChild(env, '..', 'x'), /parent name/);
  assert.throws(() => closeChild(env, 'dad', '../x'), /child name/);
});

test('5th live child refused; stale pid files cleaned and not counted', () => {
  const t = tmp();
  for (const [name, pid] of [['a', 1001], ['b', 1002], ['c', 1003]]) pidFile(t, name, pid);
  pidFile(t, 'dead', DEAD);
  assert.equal(isAlive(DEAD), false);
  assert.equal(validate(base(t)).parent, 'dad'); // 3 live + 1 dead + the new one: allowed
  assert.equal(fs.existsSync(path.join(t.dir, 'dead.pid')), false);
  pidFile(t, 'd', 1004);
  assert.equal(liveChildren({ NEST_HOME: t.home }, 'dad', info).length, 5); // 4 + the one reserved above
  assert.throws(() => validate(base(t)), /live children/);
  assert.equal(fs.readdirSync(t.dir).length, 5, 'a refused launch leaves no reservation');
});

test('pid reuse: a pid whose command line is not our runner is not live and never killed', () => {
  const t = tmp();
  // process.pid is alive but is not "node nest.mjs --run --name x": must be treated as stale.
  const other = () => ({ ppid: 1, args: 'C:\\Windows\\notepad.exe' });
  assert.equal(isRunner(process.pid, 'x', other), false);
  assert.equal(isRunner(1001, 'a', info), true);
  assert.equal(isRunner(1001, 'b', info), false, 'another child\'s runner does not count');
  assert.equal(isRunner(1001, 'a', () => ({ ppid: 1, args: 'node nest.mjs --name a' })), false, 'needs --run');
  pidFile(t, 'x', { runner: process.pid, claude: process.pid });
  assert.deepEqual(liveChildren({ NEST_HOME: t.home }, 'dad', other), []);
  pidFile(t, 'x', { runner: process.pid, claude: process.pid });
  assert.throws(() => closeChild({ NEST_HOME: t.home }, 'dad', 'x', 'linux', other), /no live child/); // would SIGTERM this test if it trusted the pid
  assert.equal(fs.existsSync(path.join(t.dir, 'x.pid')), false);
});

test('reservation: wx at validate, same name refused, young pending is live, old pending is stale', () => {
  const t = tmp();
  const a = base(t, { name: 'twin' });
  const v = validate(a);
  assert.equal(readPids(v.pidFile).runner, process.pid);
  assert.ok(readPids(v.pidFile).pending);
  assert.throws(() => validate(a), /named "twin"/);
  assert.deepEqual(liveChildren({ NEST_HOME: t.home }, 'dad', info), ['twin']);
  assert.throws(() => closeChild({ NEST_HOME: t.home }, 'dad', 'twin'), /still starting/);
  pidFile(t, 'twin', { runner: process.pid, pending: Date.now() - 61000 });
  assert.deepEqual(liveChildren({ NEST_HOME: t.home }, 'dad', info), []);
});

test('close stops claude when the runner is dead but claude proves it is ours', async () => {
  const t = tmp();
  const c = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
  const exited = new Promise((r) => c.on('exit', r));
  pidFile(t, 'kid', { runner: DEAD, claude: c.pid });
  const claudeInfo = (pid) => (pid === c.pid ? { ppid: 1, args: 'claude --name kid --permission-mode bypassPermissions' } : null);
  closeChild({ NEST_HOME: t.home }, 'dad', 'kid', process.platform, claudeInfo);
  await exited;
  assert.equal(fs.existsSync(path.join(t.dir, 'kid.pid')), false);
  assert.throws(() => closeChild({ NEST_HOME: t.home }, 'dad', 'kid'), /no live child/);
});

const A = { name: 'kid', cwd: '/w', node: 'node', args: ['--name', 'kid'] };
test('tab argv per platform', () => {
  const win = tabArgv({ ...A, platform: 'win32', env: {} });
  assert.deepEqual(win.slice(0, 6), ['wt.exe', '-w', '0', 'new-tab', '--title', 'kid']);
  assert.ok(win.includes('--run'));
  assert.deepEqual(tabArgv({ ...A, platform: 'linux', env: { TMUX: '1' } }).slice(0, 3), ['tmux', 'new-window', '-n']);
  const mac = tabArgv({ ...A, platform: 'darwin', env: {} });
  assert.equal(mac[0], 'osascript');
  assert.match(mac[2], /tell application "Terminal" to do script ".*cd '\/w'.*--run/);
  const wsl = tabArgv({ ...A, platform: 'linux', env: { WSL_DISTRO_NAME: 'Ubuntu' } });
  assert.deepEqual(wsl.slice(0, 12), ['wt.exe', '-w', '0', 'new-tab', '--title', 'kid', 'wsl.exe', '-d', 'Ubuntu', '--cd', '/w', '--exec']);
  assert.deepEqual(tabArgv({ ...A, platform: 'linux', env: {} }).slice(0, 3), ['gnome-terminal', '--tab', '--title']);
});

test('wt paths refuse ";" in any argument', () => {
  assert.throws(() => tabArgv({ ...A, platform: 'win32', env: {}, cwd: 'C:\\a;b' }), /";"/);
  assert.throws(() => tabArgv({ ...A, platform: 'linux', env: { WSL_DISTRO_NAME: 'U' }, args: ['--brief', '/x;y'] }), /";"/);
  tabArgv({ ...A, platform: 'linux', env: { TMUX: '1' }, cwd: '/a;b' }); // tmux does not split on ";" here
});

test('runner env puts claude and node first on PATH outside Windows (wsl.exe tab PATH)', () => {
  const o = { name: 'kid', parent: 'dad', depth: 1, claude: '/home/u/.local/bin/claude' };
  const e = runnerEnv({ PATH: '/usr/bin:/home/u/.local/bin' }, o, '/opt/node/bin/node', 'linux');
  assert.equal(e.PATH, '/home/u/.local/bin:/opt/node/bin:/usr/bin');
  assert.equal(e.NEST_CLAUDE, o.claude);
  assert.equal(runnerEnv({ PATH: 'C:\\x' }, o, 'C:\\n\\node.exe', 'win32').PATH, 'C:\\x');
});

test('runner env drops session vars, keeps config and auth vars, sets NEST_*', () => {
  const drop = ['CLAUDECODE', 'CLAUDE_PID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_HOST_SESSION_ID', 'CLAUDE_STATUS_SESSION'];
  const keep = ['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'ANTHROPIC_API_KEY', 'PATH'];
  const env = Object.fromEntries([...drop, ...keep].map((k) => [k, 'v']));
  const e = runnerEnv(env, { name: 'kid', parent: 'dad', depth: 2 });
  assert.deepEqual(drop.filter((k) => k in e), []);
  assert.deepEqual(keep.filter((k) => !(k in e)), []);
  assert.deepEqual([e.NEST_NAME, e.NEST_PARENT, e.NEST_DEPTH, e.NEST_MODE], ['kid', 'dad', '2', undefined]);
});

test('claude absolute path is passed to the runner and used by it', () => {
  const o = { name: 'kid', parent: 'dad', depth: 1, mode: 'plan', brief: '/b.md', claude: '/home/u/.local/bin/claude' };
  const a = childArgs(o);
  assert.deepEqual(a.slice(a.indexOf('--claude'), a.indexOf('--claude') + 2), ['--claude', o.claude]);
  assert.equal(tabArgv({ ...A, platform: 'linux', env: {}, args: a }).at(-1), o.claude);
  assert.equal(claudeCmd(o).cmd, o.claude);
  assert.equal(claudeCmd({ ...o, claude: undefined }).cmd, 'claude');
  assert.equal(resolveClaude({ NEST_CLAUDE: '/x/claude' }, 'linux'), '/x/claude');
  assert.match(prompt({ ...o, brief: '/a b/brief.md' }), /follow "\/a b\/brief\.md"\./);
});

test('where claude: first .exe wins on Windows, none is an error', () => {
  const run = (out) => () => ({ stdout: out });
  assert.equal(resolveClaude({}, 'win32', run('C:\\n\\claude.cmd\r\nC:\\u\\claude.exe\r\nC:\\z\\claude.exe\r\n')), 'C:\\u\\claude.exe');
  assert.throws(() => resolveClaude({}, 'win32', run('C:\\n\\claude.cmd\r\n')), /claude\.exe/);
  assert.equal(resolveClaude({}, 'linux', run('/u/claude\n')), '/u/claude');
});

test('pid file: plain number or JSON; close refuses unknown child', () => {
  const t = tmp();
  pidFile(t, 'a', 123);
  pidFile(t, 'b', '{"runner":5,"claude":6}');
  assert.deepEqual(readPids(path.join(t.dir, 'a.pid')), { runner: 123 });
  assert.deepEqual(readPids(path.join(t.dir, 'b.pid')), { runner: 5, claude: 6 });
  assert.throws(() => closeChild({ NEST_HOME: t.home }, 'dad', 'nobody'), /no live child/);
});

test('unreadable but alive pid is kept and close refuses; only a positive mismatch deletes', () => {
  const t = tmp();
  pidFile(t, 'x', { runner: 1001 });
  const failed = (pid) => (pid === 1001 ? undefined : null); // alive, but the query failed
  assert.deepEqual(liveChildren({ NEST_HOME: t.home }, 'dad', failed), ['x']);
  assert.throws(() => closeChild({ NEST_HOME: t.home }, 'dad', 'x', 'linux', failed), /cannot inspect/);
  assert.equal(fs.existsSync(path.join(t.dir, 'x.pid')), true);
});

test('isClaude needs claude in the command line; parent error says how to fix', () => {
  const at = (args) => () => ({ ppid: 7, args });
  assert.equal(isClaude(9, 7, 'kid', at('claude --name kid')), true);
  assert.equal(isClaude(9, 7, 'kid', at('notepad.exe')), false);
  assert.equal(isClaude(9, 99, 'kid', at('claude --name other')), false);
  assert.throws(() => checkName('my session', 'parent'), /--parent <simple-name>/);
});

test('real runner: uses the launcher home, close stops it fast (no 30 s wait)', async () => {
  const a = tmp(); // launcher's home
  const b = tmp(); // the runner tab's different env
  const fake = path.join(a.home, 'fake-claude.mjs');
  fs.writeFileSync(fake, 'setTimeout(() => {}, 60000);');
  const nestMjs = fileURLToPath(new URL('../nest.mjs', import.meta.url));
  const r = spawn(process.execPath, [nestMjs, '--run', '--name', 'kid', '--parent', 'dad', '--depth', '1', '--brief', a.brief, '--home', path.join(a.home, '.claude'), '--claude', fake],
    { stdio: 'ignore', env: { ...process.env, NEST_HOME: b.home } });
  const exited = new Promise((res) => r.on('exit', res));
  const file = path.join(a.dir, 'kid.pid');
  let pids = {};
  try {
    for (let i = 0; i < 100 && !pids.claude; i++) {
      await new Promise((res) => setTimeout(res, 100));
      try { pids = readPids(file); } catch {}
    }
    assert.equal(pids.runner, r.pid);
    assert.ok(pids.claude, 'runner recorded the claude pid under the launcher home');
    assert.equal(fs.existsSync(path.join(b.home, '.claude', 'nest')), false, 'runner env home was not used');
    const t0 = Date.now();
    closeChild({ NEST_HOME: a.home }, 'dad', 'kid');
    await Promise.race([exited, new Promise((_, rej) => setTimeout(() => rej(new Error('runner still alive')), 8000))]);
    assert.ok(Date.now() - t0 < 8000);
    // Poll briefly; a killed orphan can stay a zombie (state Z) when the container's init does not reap it, which still counts as stopped.
    const gone = () => {
      if (!isAlive(pids.claude)) return true;
      try { return /^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pids.claude}/stat`, 'utf8')); } catch { return false; }
    };
    for (let i = 0; i < 20 && !gone(); i++) await new Promise((res) => setTimeout(res, 100));
    assert.equal(gone(), true);
  } finally {
    for (const pid of [pids.claude, r.pid]) if (pid && isAlive(pid)) try { process.kill(pid); } catch {}
  }
});

test('bin shim runs main (nest.cmd once held a real newline; a symlinked path once skipped main)', () => {
  const t = tmp().home;
  const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin');
  const env = { ...process.env, NEST_HOME: t };
  const r = process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/c', path.join(bin, 'nest.cmd'), 'close', 'nobody', '--parent', 'p1'], { encoding: 'utf8', env })
    : spawnSync('sh', [path.join(bin, 'nest'), 'close', 'nobody', '--parent', 'p1'], { encoding: 'utf8', env });
  assert.match(r.stderr, /no live child "nobody" of "p1"/);
  if (process.platform !== 'win32') {
    const link = path.join(t, 'nest-link.mjs');
    fs.symlinkSync(path.join(bin, '..', 'nest.mjs'), link);
    const s = spawnSync(process.execPath, [link, 'close', 'nobody', '--parent', 'p1'], { encoding: 'utf8', env });
    assert.match(s.stderr, /no live child/);
  }
});

test('inside the desktop app nest refuses to open a tab and points to start_session (owner, #2006)', () => {
  const t = tmp();
  assert.equal(inDesktopApp({ CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }), true);
  assert.equal(inDesktopApp({ CLAUDE_CODE_DESKTOP_APP_VERSION: '6.1' }), true);
  assert.equal(inDesktopApp({ CLAUDE_CODE_ENTRYPOINT: 'cli' }), false);
  const err = [];
  const orig = console.error;
  console.error = (m) => err.push(m);
  let rc;
  try { rc = main(['kid', t.brief, '--parent', 'dad', '--dry-run'], { NEST_HOME: t.home, CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }); } finally { console.error = orig; }
  assert.equal(rc, 2);
  assert.match(err.join(' '), /start_session/);
  assert.equal(fs.existsSync(path.join(t.dir, 'kid.pid')), false); // nothing reserved
  // close still runs inside the app (it reaches the child lookup, not the refusal)
  err.length = 0;
  console.error = (m) => err.push(m);
  try { rc = main(['close', 'nobody', '--parent', 'dad'], { NEST_HOME: t.home, CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }); } finally { console.error = orig; }
  assert.equal(rc, 2);
  assert.match(err.join(' '), /no live child/);
  assert.doesNotMatch(err.join(' '), /start_session/);
});
