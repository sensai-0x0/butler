#!/usr/bin/env node
/* Dogfood demo, end to end, on synthetic data:
 *   1. generate two founders' team exports (through the extension's own teamlog.js)
 *   2. build an unsigned draft pack plus its review checklist into example-pack/
 *   3. sign it in memory with throwaway 2-of-3 keys and run the device-side verifier
 * Nothing here touches real exports or real keys; the written pack stays unsigned. */
'use strict';
const fs = require('fs');
const path = require('path');
const P = require('../../packages/packs/pack.js');
const { fixtures, T0 } = require('../../packages/packs/test/fixtures.js');

const HERE = __dirname;
const exps = fixtures();
fs.mkdirSync(path.join(HERE, 'exports'), { recursive: true });
for (const k of Object.keys(exps)) fs.writeFileSync(path.join(HERE, 'exports', k + '.export.json'), JSON.stringify(exps[k], null, 2) + '\n');
console.log('1. synthetic exports: ' + Object.keys(exps).map((k) => k + ' (' + exps[k].records.length + ' runs)').join(', '));

const now = T0 + 7 * 864e5; // fixed, so the example pack is reproducible
const res = P.build(Object.values(exps), { version: '2026.12.0', now });
const out = path.join(HERE, 'example-pack');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(res.manifest, null, 2) + '\n');
fs.writeFileSync(path.join(out, 'body.json'), JSON.stringify(res.body, null, 2) + '\n');
const banner = '> Example only: built by `demos/dogfood/run-demo.js` from synthetic exports, not real dogfood.\n\n';
fs.writeFileSync(path.join(out, 'REVIEW.md'), P.reviewMarkdown(res).replace(/\n\n/, '\n\n' + banner));
console.log('2. draft pack ' + res.manifest.version + ': ' + res.manifest.templates.join(', ') + ' (sha256 ' + res.manifest.contentSha256.slice(0, 12) + '…)');

const keys = { k1: P.keygen(), k2: P.keygen(), k3: P.keygen() };
const pinned = Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.publicKeyPem]));
let m = P.sign(res.manifest, keys.k1.privateKeyPem, 'k1');
m = P.sign(m, keys.k3.privateKeyPem, 'k3');
const ok = P.verify(m, res.body, { pinned, now, clientVersion: '0.1.0' });
const tampered = P.verify(Object.assign({}, m, { cohort: { stage: 3, percent: 100 } }), res.body, { pinned, now });
console.log('3. signed 2 of 3 (throwaway keys): verify ' + (ok.ok ? 'ok' : 'FAILED ' + ok.errors) + '; tampered cohort: ' + (tampered.ok ? 'ACCEPTED (bug)' : 'rejected'));
if (!ok.ok || tampered.ok) process.exit(1);
