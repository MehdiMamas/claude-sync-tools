import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseCli, isLocalHost, shouldClick, slug, formatFinding, dedupe, sameOrigin } from '../uicheck.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tool = path.join(here, '..', 'uicheck.mjs');

describe('pure helpers', () => {
  test('parseCli', () => {
    const o = parseCli(['http://x.test/', '--max', '3', '--off', 'overflow,dead-link', '--no-click']);
    assert.equal(o.url, 'http://x.test/');
    assert.equal(o.max, 3);
    assert.deepEqual(o.off, ['overflow', 'dead-link']);
    assert.equal(o.noClick, true);
    assert.equal(o.out, '.uicheck');
    assert.ok(o.skip.test('Delete all'));
    assert.throws(() => parseCli([]), /missing URL/);
    assert.throws(() => parseCli(['u', '--max', '0']));
  });
  test('isLocalHost', () => {
    for (const h of ['localhost', '127.0.0.1', '[::1]', '::1', 'app.localhost']) assert.ok(isLocalHost(h), h);
    for (const h of ['example.com', 'localhost.example.com']) assert.ok(!isLocalHost(h), h);
  });
  test('shouldClick', () => {
    assert.equal(shouldClick({}, 'http://localhost:3000/'), true);
    assert.equal(shouldClick({}, 'https://example.com/'), false);
    assert.equal(shouldClick({ click: true }, 'https://example.com/'), true);
    assert.equal(shouldClick({ click: true, noClick: true }, 'http://localhost/'), false);
  });
  test('slug', () => {
    assert.equal(slug('http://a.test/'), 'index');
    assert.equal(slug('http://a.test/Foo/Bar_baz.html?x=1'), 'foo-bar-baz-html');
  });
  test('formatFinding', () => {
    const f = { page: '/a', size: 'phone', rule: 'dead-click', element: 'button "Go"', message: 'click did nothing', sure: false, shot: 's.png' };
    assert.equal(formatFinding(f), '/a  phone  dead-click (maybe)  button "Go"  click did nothing  -> s.png');
    assert.ok(!formatFinding({ ...f, sure: true }).includes('maybe'));
  });
  test('dedupe', () => {
    const base = { page: '/a', size: 'phone', element: '', sure: true, shot: 's' };
    const list = [
      { ...base, rule: 'request-failed', element: '/m.json', message: 'answers 404' },
      { ...base, rule: 'console-error', message: 'Failed to load resource: the server responded with a status of 404' },
      { ...base, rule: 'console-error', message: 'boom' },
      { ...base, rule: 'console-error', message: 'boom' },
    ];
    assert.deepEqual(dedupe(list).map((f) => f.message), ['answers 404', 'boom']);
    assert.equal(dedupe([list[1]]).length, 1);
  });
  test('sameOrigin', () => {
    assert.ok(sameOrigin('http://a.test/x', 'http://a.test/y'));
    assert.ok(!sameOrigin('http://a.test/x', 'http://a.test:81/y'));
    assert.ok(!sameOrigin('nope', 'http://a.test/'));
  });
});

describe('browser', { skip: process.env.UICHECK_BROWSER !== '1' && 'set UICHECK_BROWSER=1' }, () => {
  let server, port, tmp;
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uicheck-'));
    const dir = path.join(here, 'fixtures');
    server = http.createServer((req, res) => {
      const name = path.basename(new URL(req.url, 'http://x').pathname);
      const file = path.join(dir, name);
      if (name && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(file));
      } else {
        res.writeHead(404); res.end('no');
      }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    port = server.address().port;
  });
  after(() => { server?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  // async spawn: the fixture server lives in this process and must keep answering while the tool runs
  const check = (fixture) => new Promise((resolve, reject) => {
    execFile(process.execPath, [tool, `http://127.0.0.1:${port}/${fixture}`, '--json', '--out', path.join(tmp, fixture)], { encoding: 'utf8', timeout: 60000 }, (err, stdout, stderr) => {
      const code = err ? err.code : 0;
      if (code !== 0 && code !== 1) return reject(new Error(`exit ${code}: ${stderr}`));
      resolve({ code, ...JSON.parse(stdout) });
    });
  });
  const rules = (res) => res.findings.map((f) => f.rule);

  test('clean page has no findings', async () => {
    const r = await check('clean.html');
    assert.deepEqual(r.findings, []);
    assert.equal(r.code, 0);
  });
  test('console error', async () => {
    const r = await check('console-error.html');
    assert.ok(rules(r).includes('console-error'));
    assert.equal(r.code, 1);
  });
  test('request failed, no duplicate console error', async () => {
    const r = await check('request-failed.html');
    assert.ok(rules(r).includes('request-failed'));
    assert.ok(!r.findings.some((f) => f.rule === 'console-error' && f.message.startsWith('Failed to load resource')));
  });
  test('overflow and clipped text', async () => {
    const r = await check('overflow.html');
    const msgs = r.findings.filter((f) => f.rule === 'overflow').map((f) => f.message);
    assert.ok(msgs.some((m) => m.startsWith('wider than the screen')), msgs.join());
    assert.ok(msgs.includes('text cut off'), msgs.join());
  });
  test('dead click: did nothing (maybe) and covered', async () => {
    const r = await check('dead-click.html');
    const d = r.findings.filter((f) => f.rule === 'dead-click');
    assert.ok(d.some((f) => f.message === 'click did nothing' && f.sure === false), JSON.stringify(d));
    assert.ok(d.some((f) => f.message.startsWith('covered by') && f.sure === true), JSON.stringify(d));
  });
  test('dead links', async () => {
    const r = await check('dead-link.html');
    const d = r.findings.filter((f) => f.rule === 'dead-link');
    assert.equal(d.length, 2, JSON.stringify(d));
  });
  test('hash-routed links are not dead', async () => {
    const r = await check('hash-route.html');
    assert.equal(r.findings.filter((f) => f.rule === 'dead-link').length, 0, JSON.stringify(r.findings));
  });
  test('skip regex keeps Delete untouched', async () => {
    const r = await check('skip.html');
    assert.equal(r.findings.filter((f) => f.rule === 'dead-click').length, 0);
  });
});
