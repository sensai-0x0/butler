'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const PV = require('../lib/provenance.js');
const C = require('../lib/core.js');

const T0 = 1_800_000_000_000;
const SALT = 'device-salt';
const LIN = 'linear.issue.create', GH = 'github.issue.create', DOC = 'gdocs.doc.append';

test('tokens: ids and links are normalised, free text is ignored', () => {
  const t = PV.tokensOf('See https://linear.app/acme/issue/MOB-482/login-fails?x=1, also acme/api#77 and https://github.com/Acme/API/issues/77. The login fails on Safari.');
  assert.ok(t.includes('lin:MOB-482'));
  assert.ok(t.includes('gh:acme/api#77'));
  assert.equal(t.filter((x) => x === 'gh:acme/api#77').length, 1, 'URL and short ref collapse to one token');
  assert.ok(!t.some((x) => /safari|login fails/i.test(x)));
  assert.deepEqual(PV.tokensOf('https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit#heading=h.1'), ['gdoc:1AbCdEfGhIjKlMnOp']);
  assert.deepEqual(PV.tokensOf('no ids here, just words'), []);
});

test('the table stores salted hashes only, and expires after 30 minutes', () => {
  let t = PV.record(PV.emptyTable(), LIN, PV.outputsOf({ label: 'MOB-482 created', url: 'https://linear.app/acme/issue/MOB-482' }), SALT, T0);
  const s = JSON.stringify(t);
  assert.ok(!/MOB|482|linear\.app/.test(s), s);
  assert.notEqual(PV.keyedHash('a', 'lin:MOB-482'), PV.keyedHash('b', 'lin:MOB-482'), 'salt changes the hash');
  t = PV.record(t, 'evil.node', ['lin:X-1'], SALT, T0);
  assert.ok(t.entries.every((e) => e.node === LIN), 'unknown node types are not recorded');
  assert.equal(PV.consume(t, GH, ['MOB-482'], SALT, T0 + PV.TTL_MS + 1).length, 0, 'expired entries are gone');
});

test('consume links a later step to the step whose output it contains', () => {
  let t = PV.record(PV.emptyTable(), LIN, ['lin:MOB-482'], SALT, T0);
  t = PV.record(t, DOC, ['gdoc:1AbCdEfGhIjKlMnOp'], SALT, T0);
  const m = PV.consume(t, GH, ['Fix login', 'Tracked in https://linear.app/acme/issue/MOB-482'], SALT, T0 + 1000);
  assert.deepEqual(m.sort((a, b) => a.producer.localeCompare(b.producer)), [{ producer: DOC, linked: false }, { producer: LIN, linked: true }]);
  assert.deepEqual(PV.consume(t, LIN, ['MOB-482'], SALT, T0 + 1000).filter((x) => x.producer === LIN), [], 'a node never feeds itself');
});

test('dependency: early links count at once; independence needs enough clean runs', () => {
  let st = {};
  assert.equal(PV.dependency(st, LIN, DOC), 'unknown');
  for (let i = 0; i < 4; i++) st = PV.observe(st, DOC, [{ producer: LIN, linked: false }]);
  assert.equal(PV.dependency(st, LIN, DOC), 'unknown', '4 clean runs are not enough');
  st = PV.observe(st, DOC, [{ producer: LIN, linked: false }]);
  assert.equal(PV.dependency(st, LIN, DOC), 'independent');
  let st2 = {};
  for (let i = 0; i < 2; i++) st2 = PV.observe(st2, DOC, [{ producer: LIN, linked: true }]);
  assert.equal(PV.dependency(st2, LIN, DOC), 'depends');
  let st3 = {};
  for (let i = 0; i < 9; i++) st3 = PV.observe(st3, GH, [{ producer: LIN, linked: i === 0 }]);
  assert.equal(PV.dependency(st3, LIN, GH), 'independent', 'one stray match in 9 runs is below the share');
  assert.deepEqual(Object.keys(st3), [LIN + '>' + GH], 'stats are keyed by typed node pairs only');
});

test('planDeps orders by default and parallelises only proven-independent steps', async () => {
  let st = {};
  for (let i = 0; i < 5; i++) st = PV.observe(st, GH, [{ producer: LIN, linked: false }]);
  for (let i = 0; i < 3; i++) st = PV.observe(st, DOC, [{ producer: LIN, linked: true }]);
  const plan = PV.planDeps([LIN, GH, DOC], st);
  assert.deepEqual(plan.map((n) => n.deps), [[], [], ['s0', 's1']], 'GH independent of LIN; DOC depends on LIN and is unknown on GH');
  // The plan runs on the existing scheduler: s0 and s1 overlap, s2 waits for both.
  const log = [];
  await C.runGraph(plan.map((n) => ({ id: n.id, deps: n.deps })), async (n) => { log.push('start ' + n.id); await new Promise((r) => setTimeout(r, 20)); log.push('end ' + n.id); });
  assert.deepEqual(log.slice(0, 2).sort(), ['start s0', 'start s1']);
  assert.equal(log[log.length - 2], 'start s2');
});
