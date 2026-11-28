'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../pack.js');
const TL = require('../../../extension/lib/teamlog.js');
const { fixtures, T0 } = require('./make-fixtures.js');

const NOW = T0 + 7 * 864e5;
const build = (exps, o) => P.build(exps || Object.values(fixtures()), Object.assign({ version: '2026.12.0', now: NOW }, o || {}));

test('fixtures are valid team exports with no free text', () => {
  for (const x of Object.values(fixtures())) {
    assert.deepEqual(TL.validateExport(x), []);
    const s = JSON.stringify(x);
    assert.ok(!/runId|https?:|title|body|ms"/.test(s), 'export leaks a local field');
  }
});

test('build: core templates always ship, good chains ship, a high-undo chain is held', () => {
  const { manifest, body, report } = build();
  assert.deepEqual(manifest.templates.slice(0, 3), ['W1', 'W2', 'W3']);
  const chains = body.templates.filter((t) => t.id.startsWith('C'));
  const acts = (t) => t.nodes.filter((n) => n.kind === 'action').map((n) => n.plugin).sort().join('+');
  assert.deepEqual(chains.map(acts), ['github+linear', 'gdocs+linear']);
  const held = report.rows.find((r) => r.acts.join() === 'gdocs.doc.append,github.issue.create');
  assert.equal(held.include, false);
  assert.match(held.reasons.join(), /fewer than 3 runs/);
  assert.match(held.reasons.join(), /undo rate 50%/);
});

test('build: timing comes from the coarse buckets, trigger from the modal verb', () => {
  const { body } = build();
  const byId = Object.fromEntries(body.templates.map((t) => [t.id, t]));
  assert.equal(byId.W1.edges[0].gap, '<10s');
  assert.equal(byId.W3.edges[0].gap, '1-10m');
  assert.equal(byId.W3.trigger.verb, 'finish');
  const docChain = body.templates.find((t) => t.id.startsWith('C') && t.nodes.some((n) => n.plugin === 'gdocs'));
  assert.equal(docChain.trigger.verb, 'copy');
  assert.equal(docChain.edges[0].gap, '10-60s');
  for (const t of body.templates) for (const e of t.edges) assert.ok(TL.BUCKETS.includes(e.gap));
});

test('build: accept priors are capped so dogfood never dominates a new user', () => {
  const { body } = build();
  for (const b of Object.values(body.priors.acceptBeta)) assert.ok(b.alpha + b.beta <= 22 + 1e-9, JSON.stringify(b));
  const w1 = body.priors.acceptBeta.W1;
  assert.ok(w1.alpha / (w1.alpha + w1.beta) > 0.6);
});

test('build: transition prior uses every run that contained the first step', () => {
  const { body } = build();
  const t = body.priors.transition['github.issue.create'];
  // github runs: 14 single + 6 with linear + 2 with docs = 22; chain with linear = 6.
  assert.equal(t['linear.issue.create'], +(6 / 22).toFixed(3));
  assert.ok(!('gdocs.doc.append' in t), 'held chain adds no transition');
});

test('build: deterministic hash, and the hash covers the body', () => {
  const a = build(), b = build();
  assert.equal(a.manifest.contentSha256, b.manifest.contentSha256);
  assert.equal(a.manifest.contentSha256, P.sha256(P.canonical(a.body)));
});

test('build: refuses an export with extra fields or free text', () => {
  const f = fixtures();
  const bad = JSON.parse(JSON.stringify(f.product));
  bad.records[0].shape.nodes[1].title = 'Login fails on Safari';
  assert.throws(() => build([bad, f.rnd]), /unexpected field "title"/);
  const bad2 = JSON.parse(JSON.stringify(f.product));
  bad2.records[0].shape.edges[0].gap = '4213ms';
  assert.throws(() => build([bad2]), /not a coarse bucket/);
  const bad3 = JSON.parse(JSON.stringify(f.product));
  bad3.records[0].shape.nodes[1].action = 'repo.delete';
  assert.throws(() => build([bad3]), /unknown action type/);
});

test('build: keeps only the latest export per contributor', () => {
  const f = fixtures();
  const older = Object.assign(JSON.parse(JSON.stringify(f.product)), { exportedWeek: '2026-W47' });
  const { report } = build([older, f.product, f.rnd]);
  assert.equal(report.contributors, 2);
  assert.equal(report.droppedDuplicates, 1);
});

function signedPack() {
  const res = build();
  const k = [P.keygen(), P.keygen(), P.keygen()];
  const pinned = { k1: k[0].publicKeyPem, k2: k[1].publicKeyPem, k3: k[2].publicKeyPem };
  let m = P.sign(res.manifest, k[0].privateKeyPem, 'k1');
  m = P.sign(m, k[2].privateKeyPem, 'k3');
  return { m, body: res.body, k, pinned };
}

test('verify: 2 of 3 signatures pass; one, or a duplicate kid, does not', () => {
  const { m, body, k, pinned } = signedPack();
  assert.deepEqual(P.verify(m, body, { pinned, now: NOW }), { ok: true, errors: [] });
  const one = Object.assign({}, m, { signatures: m.signatures.slice(0, 1) });
  assert.equal(P.verify(one, body, { pinned, now: NOW }).ok, false);
  const dup = Object.assign({}, m, { signatures: [m.signatures[0], m.signatures[0]] });
  assert.equal(P.verify(dup, body, { pinned, now: NOW }).ok, false);
  const stranger = P.keygen();
  const forged = P.sign(Object.assign({}, m, { signatures: m.signatures.slice(0, 1) }), stranger.privateKeyPem, 'k2');
  assert.equal(P.verify(forged, body, { pinned, now: NOW }).ok, false, 'unpinned key cannot sign as k2');
  assert.throws(() => P.sign(m, k[0].privateKeyPem, 'k1'), /already signed/);
});

test('verify: tampered manifest or body, downgrade, replay, revocation, expiry, minClient', () => {
  const { m, body, pinned } = signedPack();
  const ctx = { pinned, now: NOW };
  assert.match(P.verify(Object.assign({}, m, { cohort: { stage: 3, percent: 100 } }), body, ctx).errors.join(), /signatures/);
  const b2 = JSON.parse(JSON.stringify(body)); b2.priors.acceptBeta.W1.alpha = 99;
  assert.match(P.verify(m, b2, ctx).errors.join(), /contentSha256/);
  assert.match(P.verify(m, body, Object.assign({ installed: { version: '2026.12.0' } }, ctx)).errors.join(), /not newer/);
  assert.match(P.verify(m, body, Object.assign({ installed: { version: '2026.12.1' } }, ctx)).errors.join(), /not newer/);
  assert.match(P.verify(m, body, Object.assign({ installed: { version: '2026.11.9', revoked: ['2026.12.0'] } }, ctx)).errors.join(), /revoked/);
  assert.match(P.verify(m, body, { pinned, now: NOW + 60 * 864e5 }).errors.join(), /expired/);
  assert.match(P.verify(m, body, Object.assign({ clientVersion: '0.0.9' }, ctx)).errors.join(), /minClient/);
  assert.equal(P.verify(m, body, Object.assign({ installed: { version: '2026.11.9' }, clientVersion: '0.1.0' }, ctx)).ok, true);
});

test('verify: a pack cannot add an action type the client does not know', () => {
  const { m, body, pinned } = signedPack();
  const r = P.verify(m, body, { pinned, now: NOW, knownActions: { linear: ['issue.create'], github: ['issue.create'] } });
  assert.match(r.errors.join(), /unknown action gdocs.doc.append/);
});

test('review checklist lists shapes, priors and signing steps', () => {
  const md = P.reviewMarkdown(build());
  assert.match(md, /ships as C1/);
  assert.match(md, /held: fewer than 3 runs/);
  assert.match(md, /two of the three offline keys/);
});

test('cmpVersion orders calendar versions numerically', () => {
  assert.equal(P.cmpVersion('2026.12.10', '2026.12.9'), 1);
  assert.equal(P.cmpVersion('2026.9.0', '2026.12.0'), -1);
  assert.equal(P.cmpVersion('2026.12.0', '2026.12.0'), 0);
});
