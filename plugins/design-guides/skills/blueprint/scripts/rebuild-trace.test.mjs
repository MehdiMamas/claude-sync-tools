import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { trace, FIXED } from './rebuild-trace.mjs';

const file = fileURLToPath(new URL('./fixtures/rebuild-trace/good.json', import.meta.url));
const script = fileURLToPath(new URL('./rebuild-trace.mjs', import.meta.url));
const good = () => JSON.parse(readFileSync(file, 'utf8'));
// Runs the gate on the good fixture after one edit; returns the failed check names.
const after = (edit) => { const t = good(); edit(t); return trace(t).failures.map((f) => `${f.check} ${f.where}`); };

test('a complete trace passes', () => assert.deepEqual(trace(good()).failures, []));
test('the command exits 0 on the good fixture and 2 on a missing file', () => {
  assert.match(execFileSync(process.execPath, [script, file], { encoding: 'utf8', windowsHide: true }), /^PASS/m);
  assert.throws(() => execFileSync(process.execPath, [script, `${file}.none`], { stdio: 'pipe', windowsHide: true }), (e) => e.status === 2);
});
test('a requirement with no build step fails', () => {
  assert.deepEqual(after((t) => { delete t.requirements[0].step; }), ['no-step R1']);
  assert.deepEqual(after((t) => { t.requirements[0].step = 'S9'; }), ['no-step R1']);
});
test('a requirement with no check fails', () => assert.deepEqual(after((t) => { t.requirements[1].check = ''; }), ['no-check R2']));
test('a check that does not fail on an empty build fails', () => assert.deepEqual(after((t) => { t.requirements[1].failsOnEmpty = false; }), ['check-vacuous R2']));
test('an inventory line that maps to nothing fails', () => {
  assert.deepEqual(after((t) => { t.inventory.push({ id: 'I5', kind: 'job', name: 'nightly cleanup' }); }), ['unmapped I5']);
  assert.deepEqual(after((t) => { t.inventory[0].requirements = ['R99']; }), ['unmapped I1']);
  assert.deepEqual(after((t) => { t.inventory[3].drop = ' '; }), ['unmapped I4']);
});
test('an inventory line whose requirements is not a list is reported, not thrown', () => {
  assert.deepEqual(after((t) => { t.inventory[0].requirements = { length: 1 }; }), ['bad-shape I1']);
  assert.deepEqual(after((t) => { t.inventory[0].requirements = 'R1'; }), ['bad-shape I1']);
  for (const v of [5, true]) assert.deepEqual(after((t) => { t.inventory[0].requirements = v; }), ['bad-shape I1']);
});
test('a fixed class that is absent fails, for every class', () => {
  for (const c of FIXED) assert.deepEqual(after((t) => { delete t.classes[c]; }), [`class-missing ${c}`]);
});
test('a fixed class whose step holds no requirement of that class fails', () => {
  assert.deepEqual(after((t) => { t.classes.logging = { step: 'S1' }; }), ['class-missing logging']);
});
test('a step with no requirement, a missing then, and an unpinned spec fail', () => {
  assert.deepEqual(after((t) => { t.steps.push({ id: 'S4', title: 'Empty' }); }), ['empty-step S4']);
  assert.deepEqual(after((t) => { delete t.requirements[0].then; }), ['incomplete R1']);
  assert.deepEqual(after((t) => { t.spec = {}; }), ['no-pin spec']);
});
test('an empty file fails instead of passing', () => assert.ok(trace({}).failures.length >= 12));
test('duplicate ids fail', () => {
  assert.deepEqual(after((t) => { t.steps.push({ ...t.steps[0] }); }), [`bad-id ${good().steps[0].id}`]);
  assert.deepEqual(after((t) => { t.inventory[1].id = t.inventory[0].id; }), [`bad-id ${good().inventory[0].id}`]);
});
test('a class that is both a step and none, or none with a requirement, fails', () => {
  assert.deepEqual(after((t) => { t.classes.signing.none = 'x'; }), ['class-missing signing']);
  assert.deepEqual(after((t) => { t.classes.signing = { none: 'not signed' }; }), ['class-missing signing']);
});
test('malformed input is reported, never thrown', () => {
  for (const bad of [null, [], 5, { steps: 'abc' }, { requirements: [null] }, { steps: [null] }, { inventory: [null] }])
    assert.ok(trace(bad).failures.some((f) => f.check === 'bad-shape'), JSON.stringify(bad));
});
