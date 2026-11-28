#!/usr/bin/env node
/* Build an unsigned draft pack from team exports.
 * Usage: node packages/packs/build-pack.js --version 2026.12.0 --out packs-out/2026.12.0 export1.json export2.json */
'use strict';
const fs = require('fs');
const path = require('path');
const P = require('./pack.js');

function args(argv) {
  const o = { files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--version') o.version = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--min-runs') o.minRuns = +argv[++i];
    else if (a === '--max-undo-rate') o.maxUndoRate = +argv[++i];
    else if (a.startsWith('--')) throw new Error('unknown option ' + a);
    else o.files.push(a);
  }
  if (!o.version || !o.out || !o.files.length) throw new Error('usage: build-pack.js --version 2026.12.0 --out <dir> <export.json>...');
  return o;
}

try {
  const o = args(process.argv.slice(2));
  const exps = o.files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const opts = { version: o.version };
  if (o.minRuns != null) opts.minRuns = o.minRuns;
  if (o.maxUndoRate != null) opts.maxUndoRate = o.maxUndoRate;
  const res = P.build(exps, opts);
  fs.mkdirSync(o.out, { recursive: true });
  fs.writeFileSync(path.join(o.out, 'manifest.json'), JSON.stringify(res.manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(o.out, 'body.json'), JSON.stringify(res.body, null, 2) + '\n');
  fs.writeFileSync(path.join(o.out, 'REVIEW.md'), P.reviewMarkdown(res));
  console.log('draft pack ' + res.manifest.version + ': ' + res.manifest.templates.join(', ') + ' -> ' + o.out);
  console.log('contentSha256 ' + res.manifest.contentSha256 + ' (unsigned; see REVIEW.md)');
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
