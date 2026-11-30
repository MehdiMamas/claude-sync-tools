import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process'; // every child call passes windowsHide: true
import { fileURLToPath } from 'node:url';
import { check } from './blueprint-check.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const script = join(here, 'blueprint-check.mjs');
const TODAY = '2026-11-23';
const made = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

// A copy of a fixture canvas in a temp dir, with small edit helpers.
function fx(src = join(here, 'fixtures', 'good-change')) {
  const dir = mkdtempSync(join(tmpdir(), 'blueprint-'));
  made.push(dir);
  cpSync(src, dir, { recursive: true });
  const p = (rel) => join(dir, 'project', rel);
  const o = {
    dir,
    read: (rel) => readFileSync(p(rel), 'utf8'),
    write: (rel, text) => { mkdirSync(dirname(p(rel)), { recursive: true }); writeFileSync(p(rel), text); return o; },
    edit(rel, from, to) { const t = o.read(rel); assert.ok(t.includes(from), `${rel} lacks ${from}`); o.write(rel, t.replace(from, to)); return o; },
    editAll(rel, from, to) { const t = o.read(rel); assert.ok(t.includes(from), `${rel} lacks ${from}`); o.write(rel, t.split(from).join(to)); return o; },
    canvas(fn) { const c = JSON.parse(o.read('canvas.json')); fn(c); o.write('canvas.json', JSON.stringify(c, null, 2)); return o; },
    run: (extra = {}) => check(dir, { today: TODAY, ...extra }),
  };
  return o;
}
const has = (r, c, re) => r.failures.some((f) => f.check === c && (!re || re.test(f.message + ' ' + f.where)));
const clean = (r) => assert.deepEqual(r.failures, []);

// Adds a second version page: every v1 board is copied to v2-*, v1 is marked superseded and renamed.
function supersede(f) {
  const c0 = JSON.parse(f.read('canvas.json'));
  const keys = Object.keys(c0.boards);
  const bump = (s) => s.replace(/data-page="v1"/g, 'data-page="v2"').replace(/v1-/g, 'v2-');
  for (const k of keys) {
    const html = f.read(k);
    f.write(k.replace('v1-', 'v2-'), bump(html));
    f.edit(k, /data-status="[a-z-]+"/.exec(html)[0], 'data-status="superseded" data-superseded-by="v2"');
    f.edit(k, '<h1', `<p>Superseded: see <a href="${k.replace('v1-', 'v2-')}">v2</a>.</p><h1`);
  }
  f.edit('v2-Cover.dc.html', '</ul>', '<li><a href="#page-v1">v1 superseded</a></li></ul>');
  f.canvas((c) => {
    c.pages[0].name = 'v1 · superseded';
    c.pages.push({ id: 'v2', name: 'v2 · To-be · 2026-11-23' });
    const maxY = Math.max(...keys.map((k) => c.boards[k].y + c.boards[k].h));
    for (const k of keys) {
      const e = c.boards[k];
      c.boards[k.replace('v1-', 'v2-')] = { ...e, y: e.y + maxY + 160, page: 'v2' };
      c.order.push(k.replace('v1-', 'v2-'));
    }
  });
  return f;
}

test('good fixtures pass and list what was not checked', () => {
  const a = fx().run();
  clean(a);
  assert.ok(a.ok);
  assert.ok(a.skipped.some((s) => s.startsWith('c15')) && a.skipped.some((s) => s.startsWith('c16')));
  // the shape of a real canvas: pages "v2 (date)" + "Archive v1 (..., superseded)", no data-section, cover found by data-profile
  const v = fx(join(here, 'fixtures', 'good-versions'));
  assert.ok(!v.read('v2-Plan.dc.html').includes('data-section'));
  clean(v.run());
  // a cover that does not link the archive, or a frame it does not link, fails c13
  assert.ok(has(fx(join(here, 'fixtures', 'good-versions')).edit('v2-Cover.dc.html', '<li><a href="#page-v1">v1 (superseded)</a></li>', '').run(), 'c13', /older version "v1"/));
  assert.ok(has(fx(join(here, 'fixtures', 'good-versions')).edit('v2-Cover.dc.html', '<li><a href="v2-Plan.dc.html">Plan</a></li>', '').run(), 'c13', /does not link this frame/));
  const b = fx(join(here, 'fixtures', 'good-research')).run();
  clean(b);
  assert.ok(b.skipped.some((s) => /c7/.test(s)) && b.skipped.some((s) => /c11/.test(s)));
});

test('the template fails only on placeholders and passes once they are replaced', () => {
  const t = fx(join(here, '..', 'template'));
  const r = t.run();
  assert.ok(r.failures.length > 0);
  assert.ok(r.failures.every((f) => f.check === 'c5'), JSON.stringify(r.failures.filter((f) => f.check !== 'c5')));
  // fill the token table and every board's :root palette with one product palette
  const PAL = { bg: '#ffffff', surface: '#ffffff', ink: '#111111', muted: '#555555', line: '#767676', accent: '#1d5a8a', 'on-accent': '#ffffff', error: '#9a3b2e', 'error-bg': '#f6e6e3', ok: '#3ecf8e', 'ok-bg': '#e9f1e6', warn: '#f5a524', 'dg-bg': '#0f1115', 'dg-lane': '#171a21', 'dg-node': '#1e222b', 'dg-line': '#8a8f98', 'dg-ink': '#e8e8ea', 'dg-muted': '#9aa0aa' };
  for (const k of Object.keys(t.read('canvas.json') && JSON.parse(t.read('canvas.json')).boards)) {
    let h = t.read(k);
    for (const [n, v] of Object.entries(PAL)) h = h.split(`data-token="--${n}" data-value="[FILL]"`).join(`data-token="--${n}" data-value="${v}"`).split(`--${n}:[FILL];`).join(`--${n}:${v};`);
    t.write(k, h);
  }
  t.edit('v1-DesignDirection.dc.html', 'data-palette-source="[FILL]"', 'data-palette-source="src/theme.css"').edit('v1-DesignDirection.dc.html', '<b>[FILL]</b>', '<b>src/theme.css</b>');
  for (const rel of ['Cover', 'Domain', 'FlowMain', 'EdgeCases', 'ScenarioHappy', 'DesignTokens', 'Decisions', 'History']) t.editAll(`v1-${rel}.dc.html`, '[FILL]', 'Filled');
  for (const rel of ['StateMain', 'ScenarioError', 'ScreenStart', 'ScreenForm', 'ScreenDone', 'ScreenProblem', 'StateMatrix', 'ErSchema', 'SequenceMain', 'Endpoints', 'DesignDirection', 'DesignType', 'Plan', 'Questions']) t.editAll(`v1-${rel}.dc.html`, '[FILL]', 'Filled');
  t.write('canvas.json', t.read('canvas.json').split('[FILL]').join('Filled'));
  const t2 = fx(t.dir);
  clean(t2.run());
});

test('c1 the domain section is required, may be N/A with a reason, and is found by its heading', () => {
  const f = fx();
  assert.ok(f.read('v1-Domain.dc.html').includes('data-section="domain"'));
  const noHint = fx().edit('v1-Domain.dc.html', ' data-section="domain"', '');
  clean(noHint.run());
  const gone = fx().edit('v1-Domain.dc.html', ' data-section="domain"', '').edit('v1-Domain.dc.html', '>Domain</h1>', '>Terms</h1>');
  assert.ok(has(gone.run(), 'c1', /section "domain" has no frame/));
  const na = fx().edit('v1-Domain.dc.html', 'data-status="current"', 'data-status="na" data-na="no new objects in this change"');
  assert.ok(!has(na.run(), 'c1', /domain/));
});

test('c1 the domain section is required, may be N/A with a reason, and is found by its heading', () => {
  assert.ok(fx().read('v1-Domain.dc.html').includes('data-section="domain"'));
  clean(fx().edit('v1-Domain.dc.html', ' data-section="domain"', '').run());
  const gone = fx().edit('v1-Domain.dc.html', ' data-section="domain"', '').edit('v1-Domain.dc.html', '>Domain</h1>', '>Terms</h1>');
  assert.ok(has(gone.run(), 'c1', /section "domain" has no frame/));
  const na = fx().edit('v1-Domain.dc.html', 'data-status="current"', 'data-status="na" data-na="no new objects in this change"');
  assert.ok(!has(na.run(), 'c1', /domain/));
});

test('c0 not a Design-type canvas', () => {
  const f = fx();
  const html = join(f.dir, 'one.html');
  writeFileSync(html, '<!doctype html><html><body>hi</body></html>');
  for (const arg of [html, join(f.dir, 'project'), join(f.dir, 'missing')]) {
    const r = check(arg, { today: TODAY });
    assert.ok(has(r, 'c0', /not a Design-type canvas: create it from the Artifact Design type/), arg);
  }
  assert.ok(has(f.canvas((c) => { c.v = 2; }).run(), 'c0', /"v" must be 3/));
  assert.ok(has(fx().canvas((c) => { c.boards = {}; }).run(), 'c0', /no boards/));
  assert.ok(has(fx().canvas((c) => { c.pages = []; }).run(), 'c0', /no pages/));
  fx().write('canvas.json', '{nope');
  assert.ok(has((() => { const g = fx(); g.write('canvas.json', '{nope'); return g.run(); })(), 'c0', /valid JSON/));
});

test('c0 board files and entries', () => {
  assert.ok(has(fx().canvas((c) => { c.boards['Ghost.dc.html'] = { ...c.boards['v1-Plan.dc.html'] }; c.order.push('Ghost.dc.html'); }).run(), 'c0', /does not exist/));
  assert.ok(has(fx().write('Extra.dc.html', fx().read('v1-Plan.dc.html')).run(), 'c0', /not listed/));
  assert.ok(has(fx().write('Extra.dc.html', fx().read('v1-Plan.dc.html')).run(), 'c0', /Extra/));
  const ds = fx();
  ds.write('ds/brand/Thing.dc.html', ds.read('v1-Plan.dc.html'));
  clean(ds.run());
  assert.ok(has(fx().canvas((c) => { c.order.pop(); }).run(), 'c0', /"order" is missing/));
  assert.ok(has(fx().canvas((c) => { c.order.push('Nope.dc.html'); }).run(), 'c0', /not in "boards"/));
  assert.ok(has(fx().canvas((c) => { c.boards['v1-Plan.dc.html'].page = 'v9'; }).run(), 'c0', /not a page id/));
  assert.ok(has(fx().canvas((c) => { c.boards['v1-Plan.dc.html'].w = 20; }).run(), 'c0', /"w"/));
  assert.ok(has(fx().canvas((c) => { c.boards['v1-Plan.dc.html'].h = 9000; }).run(), 'c0', /"h"/));
  assert.ok(has(fx().canvas((c) => { c.pages[0].id = 'bad id!'; }).run(), 'c0', /must match/));
  const rename = fx();
  rename.canvas((c) => { c.boards['bad name.dc.html'] = c.boards['v1-Plan.dc.html']; delete c.boards['v1-Plan.dc.html']; c.order = c.order.map((k) => (k === 'v1-Plan.dc.html' ? 'bad name.dc.html' : k)); });
  assert.ok(has(rename.run(), 'c0', /segments start with a letter/));
});

test('c0 pages are versions', () => {
  assert.ok(has(fx().canvas((c) => { c.pages[0].id = 'plan'; c.pages[0].name = 'Plan'; for (const b of Object.values(c.boards)) b.page = 'plan'; }).run(), 'c0', /is not a version/));
  // the vN token may sit in the id or in the name
  const main = fx().canvas((c) => { c.pages[0].id = 'main'; c.pages[0].name = 'v1 (2026-11-23)'; for (const b of Object.values(c.boards)) b.page = 'main'; });
  main.write('v1-History.dc.html', main.read('v1-History.dc.html').replaceAll('data-page="v1"', 'data-page="main"'));
  clean(main.run());
  assert.ok(has(supersede(fx()).canvas((c) => { c.pages[1].id = 'x2'; c.pages[1].name = 'v1 (copy)'; for (const b of Object.values(c.boards)) if (b.page === 'v2') b.page = 'x2'; }).run(), 'c3', /two pages are version v1/));
});

test('c0 artboard file shape', () => {
  assert.ok(has(fx().edit('v1-Plan.dc.html', '<script src="./support.js"></script>', '<script src="./support.js" defer></script>').run(), 'c0', /support\.js/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', '<x-dc>', '<div>').edit('v1-Plan.dc.html', '</x-dc>', '</div>').run(), 'c0', /no <x-dc>/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'extends DCLogic', 'extends Other').run(), 'c0', /DCLogic/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', ' data-dc-script', '').run(), 'c0', /data-dc-script/));
  for (const t of ['iframe src="x"></iframe', 'object data="x"></object', 'embed src="x"']) {
    assert.ok(has(fx().edit('v1-Plan.dc.html', '<h1', `<${t}><h1`).run(), 'c0', /not allowed/), t);
  }
});

test('profile missing fails; --profile overrides data-profile', () => {
  assert.ok(has(fx().edit('v1-Cover.dc.html', ' data-profile="change"', '').run(), 'profile'));
  assert.ok(fx().edit('v1-Cover.dc.html', ' data-profile="change"', '').run({ profile: 'change' }).ok);
  assert.ok(has(fx().run({ profile: 'research' }), 'c1', /findings/));
  assert.ok(has(fx().run({ profile: 'nope' }), 'profile'));
});

test('c1 missing section, thin section, empty page, N/A rules', () => {
  assert.ok(has(fx().canvas((c) => { delete c.boards['v1-Plan.dc.html']; c.order = c.order.filter((k) => k !== 'v1-Plan.dc.html'); }).write('v1-Plan.dc.html', 'gone').run(), 'c1', /section "plan" has no frame/));
  assert.ok(has(fx().canvas((c) => { c.pages.push({ id: 'v2', name: 'v2 · Empty' }); }).run(), 'c1', /no artboard/));
  const thin = fx();
  thin.write('v1-Questions.dc.html', thin.read('v1-Questions.dc.html').replace(/<h1[\s\S]*<\/x-dc>/, '<h1>Q</h1><p>Updated 2026-11-22</p></div></div></x-dc>'));
  assert.ok(has(thin.run(), 'c1', /80 characters/));
  // N/A on a section that may not be N/A
  const na = fx().edit('v1-Plan.dc.html', 'data-status="current"', 'data-status="na" data-na="not needed"');
  assert.ok(has(na.run(), 'c1', /may be/));
  // N/A without reason
  const noWhy = fx();
  for (const rel of ['DesignDirection', 'DesignTokens', 'DesignType']) noWhy.edit(`v1-${rel}.dc.html`, 'data-status="current"', 'data-status="na"');
  assert.ok(has(noWhy.run(), 'c1', /data-na/));
  // partly N/A
  assert.ok(has(fx().edit('v1-DesignType.dc.html', 'data-status="current"', 'data-status="na" data-na="no change"').run(), 'c1', /some frames of this section are N\/A/));
  // data-na without status na
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'data-status="current"', 'data-status="current" data-na="why"').run(), 'c1', /only for boards/));
});

test('c1 data-section is required and must be a known section', () => {
  // the hint is optional: content and the heading still place the frame
  clean(fx().edit('v1-Plan.dc.html', ' data-section="plan"', '').run());
  assert.ok(has(fx().edit('v1-Plan.dc.html', ' data-section="plan"', '').edit('v1-Plan.dc.html', /<h1[^>]*>[^<]*/.exec(fx().read('v1-Plan.dc.html'))[0], '<h1>Notes').run(), 'c1', /section "plan" has no frame/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'data-section="plan"', 'data-section="bogus"').run(), 'c1', /"bogus" is unknown/));
  // a section from another profile is unknown too
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'data-section="plan"', 'data-section="findings"').run(), 'c1', /"findings" is unknown/));
});

test('c1 / c13 a fully N/A design page passes when the cover shows the reason', () => {
  const f = fx();
  for (const rel of ['DesignDirection', 'DesignTokens', 'DesignType']) f.edit(`v1-${rel}.dc.html`, 'data-status="current"', 'data-status="na" data-na="no visual change"');
  assert.ok(has(f.run(), 'c13', /N\/A reason/));
  f.edit('v1-Cover.dc.html', '<h2', '<p>Design is N/A: no visual change</p><h2');
  const r = f.run();
  clean(r);
  assert.ok(r.skipped.some((s) => s.startsWith('c11')));
});

test('versions: a second version page passes; the newest one gets the section checks', () => {
  clean(supersede(fx()).run());
  // section checks ignore a superseded v1: a v1 scenario with a broken data-flow does not fail
  const f = supersede(fx()).edit('v1-ScenarioError.dc.html', 'data-flow="v1-FlowReset:open"', 'data-flow="v1-FlowReset:ghost"');
  clean(f.run());
  // ... but the same break on the current version fails
  assert.ok(has(supersede(fx()).edit('v2-ScenarioError.dc.html', 'data-flow="v2-FlowReset:open"', 'data-flow="v2-FlowReset:ghost"').run(), 'c7', /names no node/));
  // old frames need no visual or word cap
  clean(supersede(fx()).edit('v1-Plan.dc.html', /<svg[\s\S]*?<\/svg>/.exec(fx().read('v1-Plan.dc.html'))[0], '').run());
});

test('c2 dates, status and page agreement', () => {
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'data-created="2026-11-20"', 'data-created="2026-13-45"').run(), 'c2', /data-created/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'data-updated="2026-11-22"', 'data-updated="nope"').run(), 'c2', /data-updated/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'data-created="2026-11-20"', 'data-created="2026-11-22"').edit('v1-Plan.dc.html', 'data-updated="2026-11-22"', 'data-updated="2026-11-21"').run(), 'c2', /after data-updated/));
  assert.ok(has(fx().run({ today: '2026-11-21' }), 'c2', /future/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'data-status="current"', 'data-status="done"').run(), 'c2', /invalid/));
  // the version of a board is its canvas page, not its data-page
  clean(fx().edit('v1-Plan.dc.html', 'data-page="v1"', 'data-page="plan"').run());
  assert.ok(has(fx().edit('v1-Plan.dc.html', 'Updated 2026-11-22', 'Updated recently').run(), 'c2', /visible text/));
});

test('c3 duplicates', () => {
  assert.ok(has(fx().edit('v1-FlowReset.dc.html', 'data-node="sent"', 'data-node="request"').run(), 'c3', /duplicate node/));
  assert.ok(has(fx().edit('v1-FlowReset.dc.html', 'a2e-arrow-2', 'a2e-arrow-1').run(), 'c3', /duplicate id/));
  assert.ok(has(fx().edit('v1-ScenarioError.dc.html', 'data-scenario="ScenarioError"', 'data-scenario="ScenarioHappy"').run(), 'c3', /duplicate scenario/));
  const stems = fx();
  stems.write('sub/v1-Plan.dc.html', stems.read('v1-Plan.dc.html'));
  stems.canvas((c) => { c.boards['sub/v1-Plan.dc.html'] = { ...c.boards['v1-Plan.dc.html'], x: 9000 }; c.order.push('sub/v1-Plan.dc.html'); });
  assert.ok(has(stems.run(), 'c3', /used twice/));
  assert.ok(has(fx().canvas((c) => { c.pages.push({ id: 'v1', name: 'v1 · again' }); }).run(), 'c3', /duplicate page/));
});

test('c4 links and cover reachability', () => {
  assert.ok(has(fx().edit('v1-Cover.dc.html', '</ul>', '<li><a href="Nowhere.dc.html">x</a></li></ul>').run(), 'c4', /no listed artboard/));
  assert.ok(has(fx().edit('v1-Cover.dc.html', '</ul>', '<li><a href="#top">x</a></li></ul>').run(), 'c4', /not allowed/));
  assert.ok(has(fx().edit('v1-Cover.dc.html', '</ul>', '<li><a href="#page-ghost">x</a></li></ul>').run(), 'c4', /no page/));
  assert.ok(has(fx().edit('v1-Cover.dc.html', '</ul>', '<li><a href="#artboard-Ghost">x</a></li></ul>').run(), 'c4', /no artboard/));
  assert.ok(has(fx().edit('v1-Cover.dc.html', '</ul>', '<li><a href="notes.txt">x</a></li></ul>').run(), 'c4', /not an artboard link/));
  clean(fx().edit('v1-Cover.dc.html', '</ul>', '<li><a href="#page-v1">p</a><a href="#artboard-v1-Plan">b</a><a href="/v1-Plan.dc.html">c</a><a href="https://example.com/a">e</a></li></ul>').run());
  // relative links from a sub folder
  const sub = fx();
  sub.write('sub/Extra.dc.html', sub.read('v1-Plan.dc.html'));
  sub.canvas((c) => { c.boards['sub/Extra.dc.html'] = { ...c.boards['v1-Plan.dc.html'], x: 9000 }; c.order.push('sub/Extra.dc.html'); });
  sub.edit('v1-Cover.dc.html', '</ul>', '<li><a href="sub/Extra.dc.html">e</a></li></ul>');
  sub.edit('sub/Extra.dc.html', '<h1', '<a href="../v1-Cover.dc.html">c</a><a href="/v1-Cover.dc.html">c</a><h1');
  clean(sub.run());
  // a page nothing links to
  const lonely = fx().edit('v1-Cover.dc.html', /<li><a href="v1-Plan.dc.html">Plan<\/a><\/li>/.exec(fx().read('v1-Cover.dc.html'))[0], '');
  assert.ok(has(lonely.run(), 'c13', /does not link this frame/));
});

test('c5 placeholders', () => {
  assert.ok(has(fx().edit('v1-Plan.dc.html', '<h1', '<p>[FILL]</p><h1').run(), 'c5', /\[FILL\]/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', '<h1', '<p>Lorem ipsum dolor</p><h1').run(), 'c5', /lorem/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', '<h1', '<p>TBD</p><h1').run(), 'c5', /TODO\/TBD/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', '<h1', '<p>fix this TODO later</p><h1').run(), 'c5', /TODO\/TBD/));
  assert.ok(has(fx().edit('v1-Plan.dc.html', '<h1', '<p data-x="[FILL]">x</p><h1').run(), 'c5', /\[FILL\]/));
  assert.ok(has(fx().canvas((c) => { c.title = '[FILL] title'; }).run(), 'c5', /canvas\.json/));
  clean(fx().edit('v1-Plan.dc.html', '<h1', '<p>STUDIO and TODOS and tbdx</p><h1').run());
  clean(fx().edit('v1-Plan.dc.html', '<h1', '<pre>TODO in code</pre><h1').run());
});

test('c6 diagram and svg markup', () => {
  assert.ok(has(fx().edit('v1-FlowReset.dc.html', 'data-diagram="flow"', 'data-diagram="mermaid"').run(), 'c6', /invalid/));
  assert.ok(!has(fx().edit('v1-FlowReset.dc.html', 'data-diagram="flow"', 'data-diagram="class"').run(), 'c6', /invalid/));
  assert.ok(has(fx().edit('v1-FlowReset.dc.html', 'aria-label="From Enter email to Check your email"', '').run(), 'c6', /aria-label/));
  clean(fx().edit('v1-Plan.dc.html', '<h1', '<svg aria-hidden="true" width="8" height="8"></svg><h1').run());
});

test('c7 scenarios', () => {
  assert.ok(has(fx().edit('v1-ScenarioHappy.dc.html', 'data-kind="happy"', 'data-kind="edge"').run(), 'c7', /no happy/));
  assert.ok(has(fx().edit('v1-ScenarioError.dc.html', 'data-kind="error"', 'data-kind="happy"').run(), 'c7', /no edge or error/));
  assert.ok(has(fx().edit('v1-ScenarioError.dc.html', 'data-kind="error"', 'data-kind="weird"').run(), 'c7', /invalid/));
  assert.ok(has(fx().canvas((c) => { delete c.boards['v1-ScenarioHappy.dc.html'].is_interactive; }).run(), 'c7', /is_interactive/));
  assert.ok(has(fx().canvas((c) => { c.boards['v1-ScenarioHappy.dc.html'].x += 0; }).edit('v1-ScenarioHappy.dc.html', 'data-section="play"', 'data-section="flows"').run(), 'c7', /data-section="play"/));
  assert.ok(has(fx().edit('v1-ScenarioHappy.dc.html', /data-story="[^"]*"/.exec(fx().read('v1-ScenarioHappy.dc.html'))[0], 'data-story="I want it"').run(), 'c7', /data-story/));
  const oneStep = fx();
  oneStep.write('v1-ScenarioError.dc.html', oneStep.read('v1-ScenarioError.dc.html').replace(/<li\b[\s\S]*?<\/li>/g, (m, i) => (/(expired|lapsed)"/.test(m) ? '' : m)));
  assert.ok(has(oneStep.run(), 'c7', /1 step/));
  // a step must link a screen frame; an edge scenario must link a screen in an edge state
  assert.ok(has(fx().edit('v1-ScenarioError.dc.html', 'href="v1-ScreenSent.dc.html" data-flow="v1-FlowReset:open"', 'href="v1-Plan.dc.html" data-flow="v1-FlowReset:open"').run(), 'c7', /does not link to a screen frame/));
  assert.ok(has(fx().edit('v1-ScreenExpired.dc.html', ' data-state="error"', '').run(), 'c7', /shows the edge or error/));
  assert.ok(has(fx().edit('v1-ScenarioError.dc.html', 'data-flow="v1-FlowReset:open"', 'data-flow="v1-FlowReset:ghost"').run(), 'c7', /names no node/));
  assert.ok(has(fx().edit('v1-ScenarioError.dc.html', 'data-flow="v1-FlowReset:open"', 'data-flow=""').run(), 'c7', /no data-flow/));
});

test('c8 coverage of nodes and edge nodes', () => {
  assert.ok(has(fx().edit('v1-FlowReset.dc.html', 'data-node="done"', 'data-node="done" data-x=""').edit('v1-FlowReset.dc.html', '<h1', '<div data-node="orphan"><span>x</span></div><h1').run(), 'c8', /orphan/));
  // an edge node used only by a happy scenario
  const edge = fx().edit('v1-FlowReset.dc.html', 'data-node="sent"', 'data-node="sent" data-edge');
  assert.ok(has(edge.run(), 'c8', /edge node/));
  assert.ok(has(fx().edit('v1-ScenarioError.dc.html', 'data-flow="v1-FlowReset:expired"', 'data-flow="v1-FlowReset:open"').run(), 'c8', /expired/));
  // no nodes at all
  const none = fx();
  none.write('v1-FlowReset.dc.html', none.read('v1-FlowReset.dc.html').replace(/data-node="[^"]*"/g, ''));
  assert.ok(has(none.run(), 'c7', /names no node/));
});

test('c10 a flows page needs a state board unless a flows board says why not', () => {
  const f = fx();
  f.canvas((c) => { delete c.boards['v1-StateToken.dc.html']; c.order = c.order.filter((k) => k !== 'v1-StateToken.dc.html'); });
  f.write('v1-StateToken.dc.html', 'gone');
  const g = fx();
  g.edit('v1-StateToken.dc.html', 'data-section="flows"', 'data-section="architecture"');
  assert.ok(has(g.run(), 'c10', /no state board/));
  g.edit('v1-FlowReset.dc.html', 'data-diagram="flow"', 'data-diagram="flow" data-no-states="stateless"');
  assert.ok(!has(g.run(), 'c10'));
  assert.ok(has(fx().edit('v1-FlowReset.dc.html', 'data-diagram="flow"', 'data-diagram="state"').run(), 'c10', /no flow board/));
});

test('c19 edge scenarios link to their diagram', () => {
  assert.ok(has(fx().edit('v1-ScenarioError.dc.html', 'href="v1-FlowReset.dc.html"', 'href="v1-Plan.dc.html"').run(), 'c19', /flows board/));
  assert.ok(!has(fx().edit('v1-ScenarioError.dc.html', 'href="v1-FlowReset.dc.html"', 'href="/v1-FlowReset.dc.html"').run(), 'c19'));
  // the product profile's screens section is the data-screen frames
  assert.ok(!has(fx().run({ profile: 'product' }), 'c1', /"screens" has no frame/));
});

test('c12 versions, superseded boards and pages', () => {
  clean(supersede(fx()).run());
  const edit = (rel, a, b) => supersede(fx()).edit(rel, a, b);
  // board level
  assert.ok(has(edit('v1-Questions.dc.html', ' data-superseded-by="v2"', '').run(), 'c12', /no data-superseded-by/));
  assert.ok(has(edit('v1-Questions.dc.html', 'data-superseded-by="v2"', 'data-superseded-by="v7"').run(), 'c12', /not a page id/));
  assert.ok(has(edit('v1-Questions.dc.html', 'data-superseded-by="v2"', 'data-superseded-by="v1"').run(), 'c12', /higher version/));
  assert.ok(has(edit('v2-Questions.dc.html', 'data-status="current"', 'data-status="superseded" data-superseded-by="v1"').edit('v2-Questions.dc.html', '<h1', '<p>Superseded <a href="v1-Plan.dc.html">x</a></p><h1').run(), 'c12', /higher version/));
  assert.ok(has(edit('v1-Questions.dc.html', 'Superseded: see', 'Replaced by').run(), 'c12', /word "Superseded"/));
  assert.ok(has(edit('v1-Questions.dc.html', 'href="v2-Questions.dc.html"', 'href="v1-Plan.dc.html"').run(), 'c12', /no <a href> to a board on page/));
  // page level
  assert.ok(has(edit('v1-Plan.dc.html', 'data-status="superseded" data-superseded-by="v2"', 'data-status="current"').canvas((c) => { c.pages[0].name = 'v1 · old'; }).run(), 'c12', /version "v1" is older than "v2" and must be superseded/));
  // a page counts as superseded by its name (superseded or archive) or by all its boards
  clean(supersede(fx()).canvas((c) => { c.pages[0].name = 'v1 · old'; }).run());
  clean(supersede(fx()).canvas((c) => { c.pages[0].name = 'Archive v1 (2026-11-23)'; }).run());
  // the newest version must not be superseded
  const all = supersede(fx());
  for (const k of ['Cover', 'Plan', 'Domain', 'Questions', 'History', 'Decisions', 'DesignType', 'DesignTokens', 'DesignDirection', 'ErSchema', 'SequenceMain', 'Endpoints', 'ScenarioHappy', 'ScenarioError', 'ScreenRequest', 'ScreenSent', 'ScreenNewPassword', 'ScreenHome', 'ScreenExpired', 'StateMatrix', 'FlowReset', 'EdgeCases', 'StateToken']) {
    all.edit(`v2-${k}.dc.html`, 'data-status="current"', 'data-status="superseded" data-superseded-by="v3"').edit(`v2-${k}.dc.html`, '<h1', `<p>Superseded <a href="v2-${k}.dc.html">x</a></p><h1`);
  }
  assert.ok(has(all.run(), 'c12', /newest version "v2" must not be superseded/));
});

test('c23 A2E diagram style: lanes, numbered steps, failure branch, legend, note cards, sitemap, edge-case evidence', () => {
  const F = 'v1-FlowReset.dc.html';
  assert.ok(has(fx().editAll(F, 'data-lane=', 'data-band=').run(), 'c23', /2 swimlanes/));
  assert.ok(has(fx().editAll(F, 'data-n=', 'data-x=').run(), 'c23', /numbered steps/));
  assert.ok(has(fx().edit(F, 'data-node="expired" data-edge', 'data-node="expired"').run(), 'c23', /no failure branch/));
  assert.ok(has(fx().edit(F, 'data-legend', 'data-key').run(), 'c23', /legend/));
  assert.ok(has(fx().editAll(F, 'data-card=', 'data-box=').run(), 'c23', /note cards/));
  assert.ok(has(fx().edit('v1-Cover.dc.html', 'href="v1-ScreenExpired.dc.html"', 'href="v1-Plan.dc.html"').run(), 'c23', /sitemap does not link every screen; missing: v1-ScreenExpired/));
  assert.ok(has(fx().editAll('v1-EdgeCases.dc.html', 'data-case=', 'data-row=').run(), 'c23', /no edge-case table/));
  assert.ok(has(fx().edit('v1-EdgeCases.dc.html', '<td data-evidence', '<td').run(), 'c23', /2 edge cases but 1 evidence/));
});

test('c13 the cover of the newest version links every older version', () => {
  assert.ok(has(supersede(fx()).edit('v2-Cover.dc.html', '<li><a href="#page-v1">v1 superseded</a></li>', '').run(), 'c13', /does not link the older version "v1"/));
  clean(supersede(fx()).edit('v2-Cover.dc.html', 'href="#page-v1"', 'href="v1-Plan.dc.html"').run());
});

test('c14 decisions', () => {
  assert.ok(has(fx().edit('v1-Decisions.dc.html', ' data-chosen', '').run(), 'c14', /0 options are marked/));
  const open = fx().edit('v1-Decisions.dc.html', ' data-chosen', '').edit('v1-Decisions.dc.html', 'data-status="accepted"', 'data-status="proposed"').run(); // open decision
  assert.ok(!open.failures.some((f) => /data-chosen|data-why-not/.test(JSON.stringify(f))));
  assert.ok(has(fx().edit('v1-Decisions.dc.html', '<li data-option data-why-not', '<li data-option data-chosen data-why-not').run(), 'c14', /2 options are marked/));
  assert.ok(has(fx().editAll('v1-Decisions.dc.html', /data-why-not="[^"]*"/.exec(fx().read('v1-Decisions.dc.html'))[0], 'data-why-not=""').run(), 'c14', /no data-why-not/));
  const one = fx();
  one.write('v1-Decisions.dc.html', one.read('v1-Decisions.dc.html').replace(/<li data-option data-why-not[\s\S]*?<\/li>/g, ''));
  assert.ok(has(one.run(), 'c14', /needs at least 2/));
  const none = fx();
  none.write('v1-Decisions.dc.html', none.read('v1-Decisions.dc.html').replace('data-decision=', 'data-other='));
  assert.ok(has(none.run(), 'c14', /no decision records/));
  assert.ok(has(fx().edit('v1-Decisions.dc.html', 'data-status="accepted"', 'data-status="maybe"').run(), 'c14', /invalid/));
  assert.ok(has(fx().edit('v1-Decisions.dc.html', 'data-status="accepted"', 'data-status="superseded"').run(), 'c14', /superseded-by/));
  clean(fx().edit('v1-Decisions.dc.html', 'data-status="accepted"', 'data-status="superseded" data-superseded-by="newer"').edit('v1-Decisions.dc.html', '</article>', '</article><article data-decision="newer"><ul><li data-option data-chosen>A</li><li data-option data-why-not="x">B</li></ul></article>').run());
});

test('c17 history', () => {
  const none = fx();
  none.write('v1-History.dc.html', none.read('v1-History.dc.html').replace(/<tr data-change[\s\S]*?<\/tr>/, ''));
  assert.ok(has(none.run(), 'c17', /no change rows/));
  assert.ok(has(fx().edit('v1-History.dc.html', 'data-date="2026-11-22" data-page', 'data-date="2026-02-30" data-page').run(), 'c17', /real/));
  assert.ok(has(fx().edit('v1-History.dc.html', 'data-date="2026-11-22" data-page="v1"', 'data-date="2026-11-22" data-page="ghost"').run(), 'c17', /not a page id/));
  assert.ok(has(fx().edit('v1-History.dc.html', 'data-date="2026-11-22" data-page', 'data-date="2026-11-21" data-page').run(), 'c17', /older than the newest board update/));
});

test('c18 research sources', () => {
  const r = () => fx(join(here, 'fixtures', 'good-research'));
  assert.ok(has(r().edit('v1-Sources.dc.html', 'href="https://example.com/host-a/pricing"', 'href="http://example.com/host-a/pricing"').run(), 'c18', /https/));
  assert.ok(has(r().editAll('v1-Sources.dc.html', ' data-fetched="2026-11-21"', '').run(), 'c18', /data-fetched/));
  const none = r();
  none.write('v1-Sources.dc.html', none.read('v1-Sources.dc.html').replace(/ data-source/g, ''));
  assert.ok(has(none.run(), 'c18', /no source links/));
  assert.ok(has(r().edit('v1-Decision.dc.html', ' data-chosen', '').run(), 'c14'));
});

function repoWith(f) {
  const git = (...a) => execFileSync('git', ['-C', f.dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: 'pipe', encoding: 'utf8', windowsHide: true });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'v1');
  return git;
}

test('c15 --previous-ref: history is append-only', () => {
  const f = supersede(fx());
  repoWith(f);
  const same = f.run({ previousRef: 'HEAD' });
  clean(same);
  assert.ok(!same.skipped.some((s) => s.startsWith('c15')));
  // removing a page or a board fails
  f.canvas((c) => { c.pages = c.pages.filter((p) => p.id !== 'v2'); for (const k of Object.keys(c.boards)) if (k.startsWith('v2-')) { delete c.boards[k]; c.order = c.order.filter((o) => o !== k); } });
  assert.ok(has(f.run({ previousRef: 'HEAD' }), 'c15', /page "v2"/));
  const g = fx();
  repoWith(g);
  g.canvas((c) => { delete c.boards['v1-Plan.dc.html']; c.order = c.order.filter((k) => k !== 'v1-Plan.dc.html'); });
  assert.ok(has(g.run({ previousRef: 'HEAD' }), 'c15', /board "v1-Plan\.dc\.html"/));
  // adding is fine
  const h = fx();
  repoWith(h);
  h.canvas((c) => { c.notes = 'added'; });
  assert.ok(!has(h.run({ previousRef: 'HEAD' }), 'c15'));
  assert.ok(has(h.run({ previousRef: 'no-such-ref' }), 'c15', /not a known commit/));
  assert.ok(has(h.run({ previousRef: '--output=x' }), 'c15'));
});

test('c15 the path is taken relative to the repo top; no old copy means skipped', () => {
  const f = fx();
  const top = mkdtempSync(join(tmpdir(), 'blueprint-top-'));
  made.push(top);
  cpSync(f.dir, join(top, 'docs', 'bp'), { recursive: true });
  const git = (...a) => execFileSync('git', ['-C', top, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: 'pipe', encoding: 'utf8', windowsHide: true });
  git('init', '-q');
  writeFileSync(join(top, 'README'), 'x');
  git('add', 'README');
  git('commit', '-q', '-m', 'first');
  const sub = join(top, 'docs', 'bp');
  // not yet committed there: skipped, not failed
  const r1 = check(sub, { today: TODAY, previousRef: 'HEAD' });
  assert.ok(r1.skipped.some((s) => s.startsWith('c15')));
  assert.ok(!has(r1, 'c15'));
  git('add', '-A');
  git('commit', '-q', '-m', 'v1');
  const r2 = check(sub, { today: TODAY, previousRef: 'HEAD' });
  clean(r2);
  assert.ok(!r2.skipped.some((s) => s.startsWith('c15')));
  // a folder outside any repo fails loudly
  const loose = fx();
  assert.ok(has(loose.run({ previousRef: 'HEAD' }), 'c15', /not inside a git repository|not a known commit/));
});

test('c16 issue link, with an injectable gh', () => {
  const URL = 'https://claude.ai/artifact/abc123';
  const gh = (body, comments = []) => () => JSON.stringify({ body, comments: comments.map((b) => ({ body: b })) });
  const f = () => fx();
  clean(f().run({ issue: 'o/r#5', url: URL, ghRunner: gh(`plan ${URL}`) }));
  clean(f().run({ issue: 'o/r#5', url: URL, ghRunner: gh('nothing', [`see ${URL}`]) }));
  assert.ok(has(f().run({ issue: 'o/r#5', url: URL, ghRunner: gh('nothing') }), 'c16', /not in the issue/));
  assert.ok(has(f().run({ issue: 'o/r#5' }), 'c16', /both/));
  assert.ok(has(f().run({ url: URL }), 'c16', /both/));
  assert.ok(has(f().run({ issue: 'bad', url: URL, ghRunner: gh('') }), 'c16', /owner\/repo#N/));
  assert.ok(has(f().run({ issue: 'o/r#5', url: 'https://example.com/x', ghRunner: gh('') }), 'c16', /claude\.ai\/artifact/));
  assert.ok(has(f().run({ issue: 'o/r#5', url: 'https://claude.ai/artifact/', ghRunner: gh('') }), 'c16', /claude\.ai\/artifact/));
  assert.ok(has(f().run({ issue: 'o/r#5', url: URL, ghRunner: () => { throw new Error('gh: not found'); } }), 'c16', /could not read/));
  const r = f().run({ issue: 'o/r#5', url: URL, ghRunner: (args) => { assert.deepEqual(args.slice(0, 3), ['issue', 'view', '5']); return gh(URL)(); } });
  assert.ok(r.ok);
});

test('CLI exit codes, --json and the not-a-canvas message', () => {
  const good = join(here, 'fixtures', 'good-change');
  const out = execFileSync('node', [script, good, '--today', TODAY, '--json'], { encoding: 'utf8', windowsHide: true });
  const j = JSON.parse(out);
  assert.equal(j.ok, true);
  assert.throws(() => execFileSync('node', [script, join(here, '..', 'template'), '--today', TODAY], { stdio: 'pipe', windowsHide: true }), (e) => e.status === 1 && /\[c5\]/.test(String(e.stdout)));
  const f = fx();
  const html = join(f.dir, 'page.html');
  writeFileSync(html, '<html></html>');
  assert.throws(() => execFileSync('node', [script, html], { stdio: 'pipe', windowsHide: true }), (e) => e.status === 1 && /not a Design-type canvas/.test(String(e.stdout)));
  assert.throws(() => execFileSync('node', [script], { stdio: 'pipe', windowsHide: true }), (e) => e.status === 2);
  assert.throws(() => execFileSync('node', [script, good, 'extra'], { stdio: 'pipe', windowsHide: true }), (e) => e.status === 2);
  const withRef = fx();
  repoWith(withRef);
  const o = execFileSync('node', [script, withRef.dir, '--today', TODAY, '--previous-ref', 'HEAD'], { encoding: 'utf8', windowsHide: true });
  assert.match(o, /all checks that ran passed/);
  assert.doesNotMatch(o, /c15 skipped/);
});

// ---- screens: one static frame per screen, linked by real buttons, no commentary ----
const SCREEN = 'v1-ScreenRequest.dc.html';
const addIn = (f, rel, html) => f.edit(rel, '</h1>', `</h1>${html}`);

test('c20 an app screen holds no commentary', () => {
  const bad = (html, re = /commentary/) => assert.ok(has(addIn(fx(), SCREEN, html).run(), 'c20', re), html);
  bad('<figcaption>why</figcaption>');
  bad('<aside>why</aside>');
  bad('<p data-note="x">why</p>');
  bad('<p data-annotation>why</p>');
  bad('<p data-caption>why</p>');
  bad('<p class="callout big">why</p>');
  bad('<p class="screen-explain">why</p>');
  bad('<div data-scenario="x"></div>');
  bad('<div data-diagram="flow"></div>');
  // an img alt is fine, and a plain class is fine
  clean(addIn(fx(), SCREEN, '<img src="a.png" alt="the form" width="20" height="20"><p class="field">ok</p>').run());
  // screen with no name; a screen needs is_interactive
  assert.ok(has(fx().edit(SCREEN, 'data-screen="Request"', 'data-screen=""').run(), 'c20', /data-screen is empty/));
  assert.ok(has(fx().canvas((c) => { delete c.boards[SCREEN].is_interactive; }).run(), 'c22', /is_interactive/));
  // the visible-date rule does not apply to screens
  clean(fx().edit(SCREEN, 'data-updated="2026-11-22"', 'data-updated="2026-11-21"').run());
});

test('c21 one state per frame: no tabs, hidden parts, swaps or steppers', () => {
  const bad = (rel, html, re, f = fx()) => assert.ok(has(addIn(f, rel, html).run(), 'c21', re), html);
  bad(SCREEN, '<div role="tablist"><a href="v1-ScreenHome.dc.html">Tab</a></div>', /tablist/);
  bad(SCREEN, '<details><summary>more</summary></details>', /details/);
  bad(SCREEN, '<p hidden>x</p>', /hidden attribute/);
  bad(SCREEN, '<p style="display:none">x</p>', /display:none/);
  bad(SCREEN, '<p style="visibility: hidden">x</p>', /display:none or visibility:hidden/);
  bad(SCREEN, '<sc-if value="{{ a }}"><p>x</p></sc-if>', /sc-if/);
  bad(SCREEN, '<span data-state="a"></span><span data-state="b"></span>', /data-state elements/);
  bad(SCREEN, '<span data-step></span><span data-step></span>', /data-step elements/);
  // same rules on any board of the current version: a diagram with tabs, a scenario with a stepper
  bad('v1-FlowReset.dc.html', '<div role="tablist"></div>', /tablist/);
  bad('v1-ScenarioHappy.dc.html', '<button type="button">Next</button>', /stepper button "Next"/);
  bad('v1-ScenarioHappy.dc.html', '<button type="button">Step 2</button>', /stepper button/);
  bad('v1-Plan.dc.html', '<button type="button">Back</button>', /stepper button/);
  bad('v1-ScenarioHappy.dc.html', '<sc-if value="{{ a }}"><p>x</p></sc-if>', /swaps steps/);
  // a real app screen may have its own Back/Next buttons
  clean(addIn(fx(), SCREEN, '<button type="button">Next</button>').run());
  // an old version is not held to the rule
  clean(addIn(supersede(fx()), 'v1-Plan.dc.html', '<p hidden>x</p>').run());
});

test('c22 play flow: every screen links on, links exist, and is reachable', () => {
  // no link out
  const dead = fx();
  dead.write('v1-ScreenHome.dc.html', dead.read('v1-ScreenHome.dc.html').replace(/<a href[^>]*>[\s\S]*?<\/a>/g, ''));
  assert.ok(has(dead.run(), 'c22', /no <a href/));
  // ... unless it is marked a dead end
  clean(dead.edit('v1-ScreenHome.dc.html', 'data-screen="Home"', 'data-screen="Home" data-end="session ends"').run());
  assert.ok(has(fx().edit('v1-ScreenHome.dc.html', 'data-screen="Home"', 'data-screen="Home" data-end=""').run(), 'c22', /data-end needs a reason/));
  // a link to itself is not a way on
  const self = fx();
  self.write('v1-ScreenHome.dc.html', self.read('v1-ScreenHome.dc.html').replace('v1-ScreenRequest.dc.html', 'v1-ScreenHome.dc.html'));
  assert.ok(has(self.run(), 'c22', /no <a href/));
  // dangling href
  assert.ok(has(fx().edit(SCREEN, 'href="v1-ScreenSent.dc.html"', 'href="v1-ScreenNowhere.dc.html"').run(), 'c4', /dangling link/));
  // a link to a board on another page does not count
  assert.ok(has(supersede(fx()).edit('v2-ScreenHome.dc.html', 'href="v2-ScreenRequest.dc.html"', 'href="v1-ScreenRequest.dc.html"').run(), 'c22', /no <a href/));
  // unreachable: only linked from the cover; the scenarios and screens do not reach it
  const lost = fx();
  lost.write('v1-ScenarioError.dc.html', lost.read('v1-ScenarioError.dc.html').replace(/<li\b[\s\S]*?<\/li>/g, (m) => (/ScreenExpired/.test(m) ? '' : m)));
  lost.write('v1-ScreenSent.dc.html', lost.read('v1-ScreenSent.dc.html').replace(/<a href="v1-ScreenExpired[^>]*>[\s\S]*?<\/a>/, ''));
  const r = lost.run();
  assert.ok(has(r, 'c22', /not reachable/) && has(r, 'c22', /ScreenExpired/));
  // the cover must link a first screen
  const nocover = fx();
  nocover.write('v1-Cover.dc.html', nocover.read('v1-Cover.dc.html').replace(/<li><a href="v1-Screen[^>]*>[^<]*<\/a><\/li>/g, ''));
  assert.ok(has(nocover.run(), 'c22', /cover has no link to a screen/));
});

test('c20 a screen is rebuilt markup: a screenshot img fails; screenshots only on evidence frames', () => {
  assert.ok(has(addIn(fx(), SCREEN, '<img src="s.png" alt="the form" width="390">').run(), 'c20', /Rebuild the screen as markup/));
  assert.ok(has(addIn(fx(), SCREEN, '<img src="s.png" alt="the form" style="width:100%">').run(), 'c20', /Rebuild the screen as markup/));
  assert.ok(has(addIn(fx(), 'v1-Plan.dc.html', '<img src="s.png" alt="screen" width="900">').run(), 'c20', /only evidence/));
  clean(fx().edit('v1-EdgeCases.dc.html', 'color:#b5afa4">', 'color:#b5afa4"><img src="s.png" alt="log" width="600">').run());
});

test('c20 a screen draws icons as inline SVG: an icon-font glyph fails', () => {
  assert.ok(has(addIn(fx(), SCREEN, '<span class="codicon">\uEA60</span>').run(), 'c20', /icon-font glyph/));
  assert.ok(has(addIn(fx(), SCREEN, '<style>.x::before{content:"\\ea60"}</style>').run(), 'c20', /icon-font glyph/));
  assert.ok(!has(addIn(fx(), SCREEN, '<svg viewBox="0 0 16 16" width="16"><path d="M0 0h16v16z"/></svg>').run(), 'c20', /icon-font glyph/));
});

test('c24 palette: the design page names its source; a product canvas uses only the product palette', () => {
  const D = 'v1-DesignDirection.dc.html';
  assert.ok(has(fx().edit(D, 'data-palette-source="web/src/theme.css"', '').run(), 'c24', /does not say where its palette/));
  assert.ok(has(fx().edit(D, 'from: <b>web/src/theme.css</b>', 'from: <b>the code</b>').run(), 'c24', /not shown as text/));
  assert.ok(has(fx().editAll(D, 'web/src/theme.css', 'own:').run(), 'c24', /needs the reason/));
  // an A2E colour copied onto a product canvas fails, also inside a style block or an alpha variant
  assert.ok(has(addIn(fx(), 'v1-FlowReset.dc.html', '<b style="color:#3e7bfa">x</b>').run(), 'c24', /v1-FlowReset.*#3e7bfa|#3e7bfa/));
  assert.ok(has(fx().edit('v1-Cover.dc.html', '<style>', '<style>.x{background:rgba(229,72,77,.4)}').run(), 'c24', /not in the product palette/));
  clean(addIn(fx(), 'v1-FlowReset.dc.html', '<b style="color:#9a3b2e55">alpha variant of a token</b>').run());
  // screens keep the product's own CSS; a canvas about no product picks its own look
  clean(addIn(fx(), SCREEN, '<b style="color:#3e7bfa">x</b>').run());
  clean(addIn(fx().editAll(D, 'web/src/theme.css', 'own: a research canvas about no product'), 'v1-FlowReset.dc.html', '<b style="color:#3e7bfa">x</b>').run());
});

test('c20 a scenario diagram frame holds no screen capture, only a thumbnail', () => {
  const f = (w) => addIn(fx(), 'v1-ScenarioHappy.dc.html', `<img src="s.png" alt="screen" width="${w}">`);
  assert.ok(has(f(390).run(), 'c20', /screen capture/));
  assert.ok(has(addIn(fx(), 'v1-FlowReset.dc.html', '<img src="s.png" alt="screen">').run(), 'c20', /screen capture/));
  clean(f(320).run());
});
