/* Synthetic team exports for tests and for trying the builder. They model the founders'
 * expected flows (not real data): Product mostly turns Claude answers into Linear issues
 * and docs; R&D mostly turns ChatGPT answers into GitHub issues, often chained with Linear.
 * Built through the extension's own teamlog.js, so the format cannot drift. */
'use strict';
const TL = require('../../../apps/extension/lib/teamlog.js');

const T0 = Date.UTC(2026, 10, 23, 9); // Monday of 2026-W48
let seq = 0;
function rng(seed) { let s = seed; return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); }
function idFrom(seed) { const r = rng(seed); return TL.newContributorId((n) => Array.from({ length: n }, () => Math.floor(r() * 256))); }

function founder(seed, flows) {
  let log = Object.assign(TL.defaultLog(), { contributor: idFrom(seed) });
  for (const f of flows) {
    for (let i = 0; i < f.n; i++) {
      const now = T0 + (seq++) * 3600e3;
      for (const wf of f.steps) { log = TL.count(log, wf, 'shown', now); log = TL.count(log, wf, 'accept', now); }
      const runId = 'r' + seq;
      log = TL.addRun(log, { runId, site: f.site, trigger: f.trigger, gapMs: f.gapMs, steps: f.steps, statuses: f.steps.map(() => 'ok') }, now);
      if (i < (f.undo || 0)) { log = TL.markUndone(log, runId); for (const wf of f.steps) log = TL.count(log, wf, 'undo', now); }
    }
    for (let i = 0; i < (f.dismiss || 0); i++) { const now = T0 + (seq++) * 3600e3; log = TL.count(log, f.steps[0], 'shown', now); log = TL.count(log, f.steps[0], 'dismiss', now); }
  }
  return TL.buildExport(log, T0 + 6 * 864e5);
}

function fixtures() {
  seq = 0;
  return {
    product: founder(1, [
      { site: 'claude', trigger: 'finish', gapMs: 4000, steps: ['W1'], n: 12, dismiss: 4 },
      { site: 'claude', trigger: 'copy', gapMs: 25000, steps: ['W1', 'W3'], n: 5 },
      { site: 'chatgpt', trigger: 'finish', gapMs: 90000, steps: ['W3'], n: 6, dismiss: 2 }
    ]),
    rnd: founder(2, [
      { site: 'chatgpt', trigger: 'finish', gapMs: 3000, steps: ['W2'], n: 14, undo: 1, dismiss: 3 },
      { site: 'chatgpt', trigger: 'finish', gapMs: 6000, steps: ['W2', 'W1'], n: 6 },
      { site: 'claude', trigger: 'select', gapMs: 400000, steps: ['W2', 'W3'], n: 2, undo: 1 }
    ])
  };
}

module.exports = { fixtures, T0 };
if (require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const f = fixtures();
  const out = process.argv[2] || path.join(__dirname, '..', '..', '..', 'demos', 'dogfood', 'exports');
  fs.mkdirSync(out, { recursive: true });
  for (const k of Object.keys(f)) fs.writeFileSync(path.join(out, k + '.export.json'), JSON.stringify(f[k], null, 2) + '\n');
  console.log('wrote synthetic exports to ' + out);
}
