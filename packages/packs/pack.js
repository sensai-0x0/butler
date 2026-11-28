/* Pack v0 builder and verifier. Node only, no dependencies.
 *
 * build()  turns the founders' team exports (apps/extension/lib/teamlog.js format) into a draft
 *          workflow pack in the technical spec's format: manifest + body, unsigned.
 * sign()   adds one Ed25519 signature over the canonical manifest.
 * verify() runs the device-side checks: signatures, content hash, no downgrade, expiry, minClient,
 *          known action types. Staged rollout and revocation are deferred (ADR 0011).
 *
 * Pack v0 is hand-written from dogfood, so the 20-contributor minimum does not apply to it.
 * The review checklist still flags shapes that come from a single contributor. */
'use strict';
const crypto = require('crypto');
const TL = require('../../apps/extension/lib/teamlog.js');

const PACK = 'butler.core';
const CORE = {
  W1: { plugin: 'linear', action: 'issue.create', undo: 'archive', name: 'Answer to Linear issue' },
  W2: { plugin: 'github', action: 'issue.create', undo: 'close', name: 'Answer to GitHub issue' },
  W3: { plugin: 'gdocs', action: 'doc.append', undo: 'deleteRange', name: 'Chat to Google Doc' }
};
const WF_BY_ACTION = Object.fromEntries(Object.entries(CORE).map(([wf, c]) => [c.plugin + '.' + c.action, wf]));
const DEFAULTS = { priorStrength: 20, expiresDays: 45, minClient: '0.1.0' };

// ---------- canonical JSON and hashing ----------
function canonical(x) {
  if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']';
  if (x && typeof x === 'object') return '{' + Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonical(x[k])).join(',') + '}';
  return JSON.stringify(x);
}
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function cmpVersion(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function mode(counts) {
  let best = null;
  for (const [k, v] of Object.entries(counts)) if (best == null || v > counts[best] || (v === counts[best] && k < best)) best = k;
  return best;
}

// ---------- build ----------
function actsOf(shape) { return shape.nodes.filter((n) => n.kind === 'action').map((n) => n.plugin + '.' + n.action).sort(); }

function graph(id, acts, verb, gap) {
  const nodes = [{ id: 'n0', kind: 'source', inputs: {}, timeoutMs: 0, undo: 'none' }].concat(acts.map((a, i) => {
    const wf = WF_BY_ACTION[a];
    return { id: 'n' + (i + 1), kind: 'action', plugin: CORE[wf].plugin, action: CORE[wf].action, inputs: { answer: 'n0.answer' }, mode: 'sync', timeoutMs: 10000, undo: CORE[wf].undo };
  }));
  return {
    id, version: 1, origin: 'pack',
    trigger: { app: '*', surface: 'chat.answer', verb },
    nodes,
    edges: nodes.slice(1).map((n) => ({ from: 'n0', to: n.id, port: 'answer', gap }))
  };
}

/**
 * exports: parsed team-export objects. opts: { version, now, ...DEFAULTS }.
 * Returns { manifest, body, report }. Throws if any export fails validation.
 */
function build(exportsIn, opts) {
  const o = Object.assign({}, DEFAULTS, opts || {});
  if (!/^\d{4}\.\d{1,2}\.\d+$/.test(o.version || '')) throw new Error('version must look like 2026.12.0');
  const now = o.now || Date.now();

  const problems = [];
  exportsIn.forEach((x, i) => TL.validateExport(x).forEach((e) => problems.push('export ' + (i + 1) + ': ' + e)));
  if (problems.length) throw new Error('refusing to build, exports failed validation:\n  ' + problems.slice(0, 20).join('\n  '));
  if (!exportsIn.length) throw new Error('no exports given');

  // Exports are cumulative, so keep only the latest file per contributor.
  const latest = new Map();
  for (const x of exportsIn) {
    const prev = latest.get(x.contributor);
    if (!prev || x.exportedWeek > prev.exportedWeek || (x.exportedWeek === prev.exportedWeek && x.records.length > prev.records.length)) latest.set(x.contributor, x);
  }
  const exps = Array.from(latest.values());

  // Timing and trigger per core workflow, from its single-step runs. Chained runs are
  // not mined into templates for the MVP (ADR 0011): chains are composed by the user.
  const stats = {};
  for (const wf of Object.keys(CORE)) stats[wf] = { runs: 0, contributors: new Set(), outcomes: {}, verbs: {}, gaps: {} };
  for (const x of exps) {
    for (const r of x.records) {
      const acts = actsOf(r.shape);
      if (acts.length !== 1) continue;
      const s = stats[WF_BY_ACTION[acts[0]]];
      s.runs += 1;
      s.contributors.add(x.contributor);
      s.outcomes[r.outcome] = (s.outcomes[r.outcome] || 0) + 1;
      s.verbs[r.shape.trigger.verb] = (s.verbs[r.shape.trigger.verb] || 0) + 1;
      for (const e of r.shape.edges) s.gaps[e.gap] = (s.gaps[e.gap] || 0) + 1;
    }
  }
  const rate = (s, k) => (s.runs ? (s.outcomes[k] || 0) / s.runs : 0);
  for (const s of Object.values(stats)) Object.assign(s, { undoRate: rate(s, 'undone'), failRate: rate(s, 'failed'), verb: mode(s.verbs) || 'finish', gap: mode(s.gaps) || '<10s' });

  // The three core workflows always ship; dogfood only sets their timing.
  const templates = Object.keys(CORE).map((wf) => graph(wf, [CORE[wf].plugin + '.' + CORE[wf].action], stats[wf].verb, stats[wf].gap));

  // Accept prior per workflow from response counts, capped at priorStrength pseudo-counts
  // so two founders' habits never outweigh a new user's own first responses.
  const totals = {};
  for (const wf of Object.keys(CORE)) totals[wf] = TL.emptyCounts()[wf];
  for (const x of exps) for (const w of Object.values(x.counts)) for (const wf of Object.keys(CORE)) for (const r of TL.RESPONSES) totals[wf][r] += w[wf][r];
  const acceptBeta = {};
  for (const wf of Object.keys(CORE)) {
    const t = totals[wf];
    const a = t.accept, m = t.dismiss + t.ignore + t.undo;
    const scale = a + m > o.priorStrength ? o.priorStrength / (a + m) : 1;
    acceptBeta[wf] = { alpha: +(1 + a * scale).toFixed(3), beta: +(1 + m * scale).toFixed(3) };
  }

  const body = {
    pack: PACK,
    version: o.version,
    templates,
    priors: { acceptBeta },
    provenance: { kind: 'hand-written v0 from team dogfood', contributors: exps.length, runs: exps.reduce((n, x) => n + x.records.length, 0), contributorRuleExempt: true }
  };
  const manifest = {
    pack: PACK,
    version: o.version,
    minClient: o.minClient,
    expires: new Date(now + o.expiresDays * 864e5).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    contentSha256: sha256(canonical(body)),
    templates: templates.map((t) => t.id),
    signatures: []
  };
  const report = { stats, totals, contributors: exps.length, droppedDuplicates: exportsIn.length - exps.length, opts: o };
  return { manifest, body, report };
}

// ---------- signing ----------
function signedPart(manifest) { const m = Object.assign({}, manifest); delete m.signatures; return canonical(m); }

function sign(manifest, privateKeyPem, kid) {
  if (!/^[a-z0-9-]{1,32}$/.test(kid || '')) throw new Error('kid must be short and lowercase');
  if ((manifest.signatures || []).some((s) => s.kid === kid)) throw new Error('already signed by ' + kid);
  const sig = crypto.sign(null, Buffer.from(signedPart(manifest)), crypto.createPrivateKey(privateKeyPem)).toString('base64');
  return Object.assign({}, manifest, { signatures: (manifest.signatures || []).concat([{ kid, sig }]) });
}

function keygen() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }), privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

/**
 * Device-side checks. pinned: { kid: publicKeyPem }.
 * installed: { version } of the current pack, or null. Returns { ok, errors }.
 */
function verify(manifest, body, ctx) {
  const errors = [];
  const pinned = ctx.pinned || {};
  const seen = new Set();
  let valid = 0;
  for (const s of manifest.signatures || []) {
    if (seen.has(s.kid) || !pinned[s.kid]) continue;
    seen.add(s.kid);
    try { if (crypto.verify(null, Buffer.from(signedPart(manifest)), crypto.createPublicKey(pinned[s.kid]), Buffer.from(s.sig, 'base64'))) valid++; } catch (e) { /* bad signature bytes */ }
  }
  if (valid < (ctx.minSignatures || 2)) errors.push('needs ' + (ctx.minSignatures || 2) + ' valid signatures from pinned keys, has ' + valid);
  if (manifest.contentSha256 !== sha256(canonical(body))) errors.push('contentSha256 does not match the body');
  if (body.version !== manifest.version || body.pack !== manifest.pack) errors.push('body and manifest disagree on pack or version');
  const inst = ctx.installed;
  if (inst && cmpVersion(manifest.version, inst.version) <= 0) errors.push('version ' + manifest.version + ' is not newer than installed ' + inst.version);
  if (Date.parse(manifest.expires) <= (ctx.now || Date.now())) errors.push('pack expired');
  if (ctx.clientVersion && cmpVersion(ctx.clientVersion, manifest.minClient) < 0) errors.push('client ' + ctx.clientVersion + ' is older than minClient ' + manifest.minClient);
  const known = ctx.knownActions || TL.ACTIONS;
  for (const t of body.templates || []) {
    for (const n of t.nodes || []) if (n.kind === 'action' && !(known[n.plugin] || []).includes(n.action)) errors.push('template ' + t.id + ' uses unknown action ' + n.plugin + '.' + n.action);
    if ((t.nodes || []).length > 8) errors.push('template ' + t.id + ' has more than 8 nodes');
  }
  if (canonical((body.templates || []).map((t) => t.id)) !== canonical(manifest.templates)) errors.push('manifest template list does not match the body');
  return { ok: !errors.length, errors };
}

// ---------- review checklist ----------
function reviewMarkdown(res) {
  const { manifest, report } = res;
  const pct = (x) => Math.round(x * 100) + '%';
  const lines = [
    '# Pack review: ' + manifest.pack + ' ' + manifest.version,
    '',
    'Draft built from ' + report.contributors + ' contributor export(s)' + (report.droppedDuplicates ? ' (' + report.droppedDuplicates + ' older duplicate export(s) ignored)' : '') + '. Unsigned. Content hash `' + manifest.contentSha256 + '`.',
    '',
    '## Core workflows (single-step runs)',
    '',
    '| Workflow | Runs | Contributors | Undo | Fail | Trigger | Gap |',
    '| --- | --- | --- | --- | --- | --- | --- |'
  ];
  for (const wf of Object.keys(CORE)) {
    const r = report.stats[wf];
    lines.push('| ' + wf + ' ' + CORE[wf].name + ' | ' + r.runs + ' | ' + r.contributors.size + ' | ' + pct(r.undoRate) + ' | ' + pct(r.failRate) + ' | ' + r.verb + ' | ' + r.gap + ' |');
  }
  lines.push('', '## Accept priors (capped at ' + report.opts.priorStrength + ' pseudo-counts)', '', '| Workflow | Shown | Accept | Dismiss | Ignore | Undo | Beta(α, β) |', '| --- | --- | --- | --- | --- | --- | --- |');
  for (const wf of Object.keys(CORE)) {
    const t = report.totals[wf], b = res.body.priors.acceptBeta[wf];
    lines.push('| ' + wf + ' ' + CORE[wf].name + ' | ' + t.shown + ' | ' + t.accept + ' | ' + t.dismiss + ' | ' + t.ignore + ' | ' + t.undo + ' | ' + b.alpha + ', ' + b.beta + ' |');
  }
  lines.push('',
    '## Checklist before signing (both signers)',
    '',
    '- [ ] Every export was produced by the extension and handed over by its owner; none was edited by hand.',
    '- [ ] `node packages/packs/build-pack.js` rebuilt the same `contentSha256` from the same exports on the second signer\'s machine.',
    '- [ ] No template uses an action, site or permission the installed client lacks (the verifier checks this; confirm it passed).',
    '- [ ] Accept priors look plausible: no workflow above 0.8 or below 0.2 mean without a reason.',
    '- [ ] `expires` (' + manifest.expires + ') and `minClient` (' + manifest.minClient + ') are right.',
    '- [ ] Signed with two of the three offline keys (`node packages/packs/sign.js`), and `verify` passes with the pinned public keys.',
    '');
  return lines.join('\n');
}

module.exports = { build, sign, verify, keygen, canonical, sha256, cmpVersion, reviewMarkdown, CORE, DEFAULTS };
