'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/core.js');
const X = require('../lib/extract.js');

const T0 = 1_800_000_000_000;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);

test('trust controller moves tau by eta * signal, undo weighs most', () => {
  let p = C.defaultProfile(T0);
  close(p.workflows.W1.tau, 0.45);
  p = C.applyResponse(p, 'W1', 'accept', T0); close(p.workflows.W1.tau, 0.42);
  p = C.applyResponse(p, 'W1', 'ignore', T0); close(p.workflows.W1.tau, 0.43);
  p = C.applyResponse(p, 'W1', 'dismiss', T0); close(p.workflows.W1.tau, 0.45);
  p = C.applyResponse(p, 'W1', 'undo', T0); close(p.workflows.W1.tau, 0.50);
  assert.ok(C.SIGNAL.undo > C.SIGNAL.dismiss && C.SIGNAL.dismiss > C.SIGNAL.ignore);
  // other workflows untouched
  close(p.workflows.W2.tau, 0.45);
});

test('tau is clipped to [0.3, 0.9]', () => {
  let p = C.defaultProfile(T0);
  for (let i = 0; i < 50; i++) p = C.applyResponse(p, 'W2', 'accept', T0);
  close(p.workflows.W2.tau, 0.3);
  for (let i = 0; i < 50; i++) p = C.applyResponse(C.resumeWorkflow(p, 'W2'), 'W2', 'undo', T0 + i * 8 * C.DAY);
  close(p.workflows.W2.tau, 0.9);
});

test('applyResponse does not mutate its input', () => {
  const p = C.defaultProfile(T0);
  C.applyResponse(p, 'W1', 'accept', T0);
  assert.equal(p.workflows.W1.accepts, 0);
});

test('spacing doubles after two misses, halves after two accepts, within bounds', () => {
  let p = C.defaultProfile(T0);
  assert.equal(p.workflows.W3.spacingMs, 2 * C.MIN);
  p = C.applyResponse(p, 'W3', 'ignore', T0);
  assert.equal(p.workflows.W3.spacingMs, 2 * C.MIN);
  p = C.applyResponse(p, 'W3', 'ignore', T0);
  assert.equal(p.workflows.W3.spacingMs, 4 * C.MIN);
  p = C.applyResponse(p, 'W3', 'accept', T0);
  p = C.applyResponse(p, 'W3', 'accept', T0);
  assert.equal(p.workflows.W3.spacingMs, 2 * C.MIN);
  for (let i = 0; i < 20; i++) p = C.applyResponse(p, 'W3', 'accept', T0);
  assert.equal(p.workflows.W3.spacingMs, C.SPACING_MIN);
  for (let i = 0; i < 40; i++) p = C.applyResponse(C.resumeWorkflow(p, 'W3'), 'W3', 'ignore', T0);
  assert.equal(p.workflows.W3.spacingMs, C.SPACING_MAX);
  assert.equal(C.spacingAllows(p, 'W3', T0, T0 + C.SPACING_MAX - 1), false);
  assert.equal(C.spacingAllows(p, 'W3', T0, T0 + C.SPACING_MAX), true);
  assert.equal(C.spacingAllows(p, 'W3', 0, T0), true);
});

test('four dismissals in a row pause the workflow for 7 days; accept resets the streak', () => {
  let p = C.defaultProfile(T0);
  for (let i = 0; i < 3; i++) p = C.applyResponse(p, 'W1', 'dismiss', T0);
  p = C.applyResponse(p, 'W1', 'accept', T0);
  for (let i = 0; i < 3; i++) p = C.applyResponse(p, 'W1', 'dismiss', T0);
  assert.equal(p.workflows.W1.pausedUntil, 0);
  p = C.applyResponse(p, 'W1', 'dismiss', T0);
  assert.equal(p.workflows.W1.pausedUntil, T0 + 7 * C.DAY);
  assert.match(p.workflows.W1.pauseReason, /4 dismissals/);
  p = C.resumeWorkflow(p, 'W1');
  assert.equal(p.workflows.W1.pausedUntil, 0);
});

test('two undos within 7 days pause; undos 8 days apart do not', () => {
  let p = C.defaultProfile(T0);
  p = C.applyResponse(p, 'W2', 'undo', T0);
  p = C.applyResponse(p, 'W2', 'undo', T0 + 8 * C.DAY);
  assert.equal(p.workflows.W2.pausedUntil, 0);
  p = C.applyResponse(p, 'W2', 'undo', T0 + 9 * C.DAY);
  assert.equal(p.workflows.W2.pausedUntil, T0 + 16 * C.DAY);
  assert.equal(p.workflows.W2.cleanRuns, 0);
});

test('rank: context lifts the right workflow and the gate respects tau', () => {
  const p = C.defaultProfile(T0);
  const all = { W1: true, W2: true, W3: true };
  const code = X.features({ text: 'TypeError: x is undefined\n```js\nfoo()\n```', hasCode: true });
  assert.equal(C.rank(p, code, all, T0).ranked[0].id, 'W2');
  const bug = X.features({ text: 'Steps to reproduce: the login button fails on iOS. Expected behaviour: it works. TODO fix.' });
  assert.equal(C.rank(p, bug, all, T0).ranked[0].id, 'W1');
  const long = X.features({ text: 'In summary, ' + 'the key points are many. '.repeat(150), headings: ['A', 'B', 'C'] });
  assert.equal(C.rank(p, long, all, T0).ranked[0].id, 'W3');
  // Plain short chat answer: below the pack threshold, no chip.
  const plain = X.features({ text: 'Sure, happy to help with that.' });
  assert.equal(C.rank(p, plain, all, T0).show, false);
  // Unavailable and paused workflows are never suggested.
  assert.ok(!C.rank(p, code, { W1: true, W2: false, W3: true }, T0).ranked.some((r) => r.id === 'W2'));
  let paused = p;
  for (let i = 0; i < 4; i++) paused = C.applyResponse(paused, 'W2', 'dismiss', T0);
  assert.ok(!C.rank(paused, code, all, T0).ranked.some((r) => r.id === 'W2'));
});

test('rank: the user\'s own history dominates once established', () => {
  let p = C.defaultProfile(T0);
  const all = { W1: true, W2: true, W3: true };
  const code = X.features({ text: 'TypeError at line 3\n```\nx\n```', hasCode: true });
  for (let i = 0; i < 20; i++) p = C.applyResponse(p, 'W2', 'ignore', T0);
  for (let i = 0; i < 20; i++) p = C.applyResponse(p, 'W1', 'accept', T0);
  const r = C.rank(p, code, all, T0);
  assert.equal(r.ranked[0].id, 'W1');
  assert.ok(r.ranked.find((x) => x.id === 'W2').ownShare > 0.6);
  assert.match(C.explain(r.ranked[0]), /Based on your last 20 responses/);
  assert.match(C.explain(C.rank(C.defaultProfile(), code, all).ranked[0]), /not yet learned from you/);
});

test('timing: trigger policy learns copy-first readers from 5 answers', () => {
  let p = C.defaultProfile(T0);
  assert.equal(C.triggerPolicy(p).mode, 'finish');
  for (let i = 0; i < 4; i++) p = C.recordTriggerHabit(p, true);
  assert.equal(C.triggerPolicy(p).learned, false);
  p = C.recordTriggerHabit(p, true);
  assert.equal(C.triggerPolicy(p).mode, 'copy');
  for (let i = 0; i < 20; i++) p = C.recordTriggerHabit(p, false);
  assert.equal(C.triggerPolicy(p).mode, 'finish');
  assert.equal(p.timing.copyFirst.length, 20);
  for (const ms of [100, 200, 300, 400, 5000]) p = C.recordTiming(p, 'shownToAccept', ms);
  assert.equal(C.quantile(p.timing.shownToAccept, 0.5), 300);
});

test('normalizeProfile fills missing fields and rejects unknown versions', () => {
  const p = C.normalizeProfile({ v: 1, workflows: { W1: { tau: 0.7 } } });
  assert.equal(p.workflows.W1.tau, 0.7);
  assert.equal(p.workflows.W1.spacingMs, C.SPACING_START);
  assert.ok(p.workflows.W3);
  assert.equal(C.normalizeProfile({ v: 99 }).workflows.W1.tau, 0.45);
});

test('makeEvent keeps only typed fields, never text', () => {
  const e = C.makeEvent({ verb: 'accept', wf: 'W1', app: 'claude', input: 'key', text: 'secret answer', features: { intent: 'bug', lenBucket: 2, raw: 'x' } }, T0);
  assert.deepEqual(Object.keys(e).sort(), ['app', 'features', 'id', 'input', 'surface', 'ts', 'v', 'verb', 'wf']);
  assert.deepEqual(e.features, { intent: 'bug', lenBucket: 2 });
  assert.ok(!JSON.stringify(e).includes('secret'));
  assert.equal(C.makeEvent({ verb: 'keystroke' }), null);
  const pruned = C.pruneEvents([{ ts: T0 - 31 * C.DAY }, { ts: T0 - C.DAY }], T0);
  assert.equal(pruned.length, 1);
});

test('runGraph runs independent steps in parallel, ordered steps in order', async () => {
  const log = [];
  let live = 0, peak = 0;
  const exec = (n) => new Promise((res) => {
    live++; peak = Math.max(peak, live); log.push('start ' + n.id);
    setTimeout(() => { live--; log.push('end ' + n.id); res(n.id + '-out'); }, 20);
  });
  const t = Date.now();
  const r = await C.runGraph([{ id: 'a', plugin: 'linear' }, { id: 'b', plugin: 'github' }, { id: 'c', plugin: 'gdocs' }], exec);
  assert.ok(Date.now() - t < 55, 'three independent 20 ms steps should overlap');
  assert.equal(peak, 3);
  assert.equal(r.a.status, 'ok');

  log.length = 0;
  const seen = {};
  const r2 = await C.runGraph([{ id: 'b', plugin: 'github', deps: ['a'] }, { id: 'a', plugin: 'linear' }],
    (n, deps) => { seen[n.id] = deps; return exec(n); });
  assert.deepEqual(log, ['start a', 'end a', 'start b', 'end b']);
  assert.deepEqual(seen.b, { a: 'a-out' });
  assert.equal(r2.b.value, 'b-out');
});

test('runGraph caps per-plugin concurrency at 2 and skips dependants of failures', async () => {
  let live = 0, peak = 0;
  const exec = (n) => new Promise((res, rej) => {
    live++; peak = Math.max(peak, live);
    setTimeout(() => { live--; if (n.id === 'x') rej(new Error('boom')); else res(1); }, 10);
  });
  await C.runGraph([1, 2, 3, 4].map((i) => ({ id: 'n' + i, plugin: 'linear' })), exec);
  assert.equal(peak, 2);
  const r = await C.runGraph([{ id: 'x', plugin: 'github' }, { id: 'y', plugin: 'linear', deps: ['x'] }, { id: 'z', plugin: 'gdocs' }], exec);
  assert.equal(r.x.status, 'error');
  assert.equal(r.x.error, 'boom');
  assert.equal(r.y.status, 'skipped');
  assert.equal(r.z.status, 'ok');
});

test('runGraph rejects cycles, unknown deps and graphs over 8 nodes', async () => {
  await assert.rejects(C.runGraph([{ id: 'a', deps: ['b'] }, { id: 'b', deps: ['a'] }], () => 1), /cycle/);
  await assert.rejects(C.runGraph([{ id: 'a', deps: ['q'] }], () => 1), /unknown dep/);
  await assert.rejects(C.runGraph(Array.from({ length: 9 }, (_, i) => ({ id: 'n' + i })), () => 1), /8 nodes/);
});

test('extraction: titles, slots and todo lines', () => {
  assert.equal(X.title({ headings: ['Login fails on iOS 18'], text: 'x' }), 'Login fails on iOS 18');
  assert.equal(X.title({ text: 'The cache is never invalidated. Here is why.' }), 'The cache is never invalidated');
  assert.equal(X.title({ text: '' }), 'Untitled');
  assert.ok(X.title({ text: 'a'.repeat(200) }).length <= 80);
  const ctx = { text: 'Bug.\n- [ ] add test\nTODO: ship fix', markdown: 'Bug.\n- [ ] add test\nTODO: ship fix', url: 'https://claude.ai/chat/1', site: 'claude', settings: { dryRun: true, linearTeams: [{ id: 't1', key: 'MOB', name: 'Mobile' }] }, profile: C.defaultProfile() };
  const w1 = X.slots('W1', ctx);
  assert.equal(w1.teamId, 't1');
  assert.equal(w1.teamLabel, 'MOB');
  assert.match(w1.body, /From Claude: https:\/\/claude\.ai\/chat\/1/);
  assert.equal(X.describe('W1', w1), 'Create Linear issue in MOB');
  assert.equal(X.slots('W2', ctx).repo, 'you/demo-repo');
  const w3 = X.slots('W3', ctx);
  assert.deepEqual(w3.todos, ['add test', 'ship fix']);
  assert.equal(w3.mode, 'fallback');
  assert.match(X.describe('W3', w3), /docs\.new/);
  assert.equal(X.features({ text: 'x'.repeat(6000) }).lenBucket, 4);
});
