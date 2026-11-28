#!/usr/bin/env node
/* Pack signing. Private keys live offline with each signer and are never committed.
 *   node packages/packs/sign.js keygen <kid> <dir>        writes <kid>.key.pem (private) and <kid>.pub.pem
 *   node packages/packs/sign.js sign <kid> <key.pem> <packDir>
 *   node packages/packs/sign.js verify <packDir> <kid>=<pub.pem> [<kid>=<pub.pem> ...] */
'use strict';
const fs = require('fs');
const path = require('path');
const P = require('./pack.js');

const [cmd, ...rest] = process.argv.slice(2);
try {
  if (cmd === 'keygen') {
    const [kid, dir] = rest;
    if (!kid || !dir) throw new Error('usage: sign.js keygen <kid> <dir>');
    const k = P.keygen();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, kid + '.key.pem'), k.privateKeyPem, { mode: 0o600 });
    fs.writeFileSync(path.join(dir, kid + '.pub.pem'), k.publicKeyPem);
    console.log('wrote ' + kid + '.key.pem (keep offline) and ' + kid + '.pub.pem');
  } else if (cmd === 'sign') {
    const [kid, keyFile, dir] = rest;
    if (!kid || !keyFile || !dir) throw new Error('usage: sign.js sign <kid> <key.pem> <packDir>');
    const mf = path.join(dir, 'manifest.json');
    const m = P.sign(JSON.parse(fs.readFileSync(mf, 'utf8')), fs.readFileSync(keyFile, 'utf8'), kid);
    fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
    console.log('signed by ' + kid + ' (' + m.signatures.length + ' signature(s))');
  } else if (cmd === 'verify') {
    const [dir, ...keys] = rest;
    const pinned = Object.fromEntries(keys.map((k) => { const i = k.indexOf('='); return [k.slice(0, i), fs.readFileSync(k.slice(i + 1), 'utf8')]; }));
    const r = P.verify(JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(dir, 'body.json'), 'utf8')), { pinned });
    console.log(r.ok ? 'verify: ok' : 'verify: FAILED\n  ' + r.errors.join('\n  '));
    process.exit(r.ok ? 0 : 1);
  } else throw new Error('usage: sign.js keygen|sign|verify ...');
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
