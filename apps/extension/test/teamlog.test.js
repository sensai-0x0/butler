'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const TL = require('../lib/teamlog.js');

const T0 = Date.UTC(2026, 10, 25, 14, 33, 7);
const fresh = () => Object.assign(TL.defaultLog(), { contributor: TL.newContributorId((n) => new Uint8Array(n).fill(7)) });

test('gap buckets are the four coarse ones from the spec', () => {
  assert.equal(TL.gapBucket(0), '<10s');
  assert.equal(TL.gapBucket(9999), '<10s');
  assert.equal(TL.gapBucket(10000), '10-60s');
  assert.equal(TL.gapBucket(59999), '10-60s');
  assert.equal(TL.gapBucket(60000), '1-10m');
  assert.equal(TL.gapBucket(600000), '>10m');
  assert.equal(TL.gapBucket(-1), null);
  assert.equal(TL.gapBucket(NaN), null);
});

test('isoWeek is coarse and correct at year edges', () => {
  assert.equal(TL.isoWeek(T0), '2026-W48');
  assert.equal(TL.isoWeek(Date.UTC(2027, 0, 1)), '2026-W53');
  assert.equal(TL.isoWeek(Date.UTC(2025, 11, 29)), '2026-W01');
});

test('shape is canonical: chain order does not change the key', () => {
  const a = TL.shapeOf({ site: 'chatgpt', trigger: 'finish', gapMs: 3000, steps: ['W2', 'W1'] });
  const b = TL.shapeOf({ site: 'chatgpt', trigger: 'finish', gapMs: 5000, steps: ['W1', 'W2'] });
  assert.deepEqual(a, b);
  assert.equal(TL.shapeKey(a), 'chatgpt.finish > github.issue.create | linear.issue.create @<10s');
  assert.equal(a.edges.length, 2);
  assert.ok(a.edges.every((e) => e.from === 'n0'), 'independent steps hang off the source');
});

test('shape rejects unknown sites, triggers and workflows', () => {
  assert.equal(TL.shapeOf({ site: 'evil.com', trigger: 'finish', steps: ['W1'] }), null);
  assert.equal(TL.shapeOf({ site: 'claude', trigger: 'paste', steps: ['W1'] }), null);
  assert.equal(TL.shapeOf({ site: 'claude', trigger: 'finish', steps: ['W1', 'W9'] }), null);
  assert.equal(TL.shapeOf({ site: 'claude', trigger: 'finish', steps: [] }), null);
});

test('addRun stores a bucket and the week, never exact times or content', () => {
  let log = fresh();
  log = TL.addRun(log, { runId: 'abc', site: 'claude', trigger: 'copy', gapMs: 42317, steps: ['W3'], statuses: ['ok'], title: 'secret', url: 'https://x' }, T0);
  const s = JSON.stringify(log);
  assert.ok(!/42317|secret|https|14:33/.test(s), s);
  assert.equal(log.records[0].week, '2026-W48');
  assert.equal(log.records[0].shape.edges[0].gap, '10-60s');
  assert.deepEqual(TL.validateLog(log), []);
});

test('undo flips the outcome; export drops the local runId', () => {
  let log = fresh();
  log = TL.addRun(log, { runId: 'r1', site: 'chatgpt', trigger: 'finish', gapMs: 1000, steps: ['W2', 'W1'], statuses: ['ok', 'error'] }, T0);
  assert.equal(log.records[0].outcome, 'partial');
  log = TL.markUndone(log, 'r1');
  const x = TL.buildExport(log, T0);
  assert.equal(x.records[0].outcome, 'undone');
  assert.ok(!('runId' in x.records[0]));
  assert.deepEqual(TL.validateExport(x), []);
});

test('counts are per ISO week and per workflow, and prune after 8 weeks', () => {
  let log = fresh();
  log = TL.count(log, 'W1', 'shown', T0);
  log = TL.count(log, 'W1', 'accept', T0);
  log = TL.count(log, 'W9', 'accept', T0);
  log = TL.count(log, 'W1', 'telepathy', T0);
  assert.equal(log.counts['2026-W48'].W1.accept, 1);
  assert.equal(log.counts['2026-W48'].W1.shown, 1);
  log = TL.addRun(log, { runId: 'r', site: 'claude', trigger: 'finish', gapMs: 1, steps: ['W1'], statuses: ['ok'] }, T0);
  const later = T0 + 10 * 7 * 864e5;
  log = TL.count(log, 'W2', 'shown', later);
  assert.deepEqual(Object.keys(log.counts), [TL.isoWeek(later)]);
  assert.equal(log.records.length, 0);
});

test('validator rejects any field outside the closed vocabulary', () => {
  let log = fresh();
  log = TL.addRun(log, { runId: 'r', site: 'claude', trigger: 'finish', gapMs: 1, steps: ['W1'], statuses: ['ok'] }, T0);
  const x = TL.buildExport(log, T0);
  const cases = [
    (y) => { y.records[0].text = 'hello'; },
    (y) => { y.records[0].shape.trigger.app = 'mail.google.com'; },
    (y) => { y.records[0].shape.edges[0].gap = 1234; },
    (y) => { y.records[0].shape.nodes[1].inputs = { title: 'x' }; },
    (y) => { y.records[0].key = 'claude.finish > linear.issue.create @<10s // Bug in login'; },
    (y) => { y.counts['2026-W48'] = { W1: { shown: 1, accept: 0, dismiss: 0, ignore: 0, undo: 0, note: 'x' } }; },
    (y) => { y.contributor = 'alice@example.com'; },
    (y) => { y.email = 'x'; }
  ];
  for (const mutate of cases) {
    const y = JSON.parse(JSON.stringify(x));
    mutate(y);
    assert.ok(TL.validateExport(y).length > 0, 'accepted: ' + mutate.toString());
  }
});

test('buildExport refuses a corrupted log rather than exporting it', () => {
  const log = fresh();
  log.records.push({ week: '2026-W48', key: 'k', shape: { trigger: { app: 'claude', verb: 'finish' }, nodes: [], edges: [] }, outcome: 'ok', runId: 'r', answer: 'leak' });
  assert.throws(() => TL.buildExport(log, T0), /failed validation/);
});
