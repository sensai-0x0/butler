'use strict';
/* Pre-release security fixes from notes-for-mvp.md section 4. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build, strip } = require('../scripts/build-release.js');

const MAIN = fs.readFileSync(path.join(__dirname, '..', 'content', 'main.js'), 'utf8');

test('every captured user-input handler in the content script checks isTrusted first', () => {
  const kd = MAIN.indexOf("window.addEventListener('keydown'");
  assert.ok(kd > 0);
  assert.match(MAIN.slice(kd, kd + 400), /^\s*window\.addEventListener\('keydown', \(e\) => \{\s*(\/\/[^\n]*\n\s*)*if \(!e\.isTrusted\) return;/);
  assert.match(MAIN, /addEventListener\('copy', \(e\) => \{ if \(e\.isTrusted\)/);
  assert.match(MAIN, /addEventListener\('mouseup', \(e\) => \{ if \(e\.isTrusted\)/);
  assert.match(MAIN, /function onClick\(e\) \{\s*if \(!e\.isTrusted\) return;/);
});

test('the probe hook is fenced as dev-only and gated to unpacked installs', () => {
  const start = MAIN.indexOf('/* @dev-only:start */');
  const end = MAIN.indexOf('/* @dev-only:end */');
  const probe = MAIN.indexOf('butler:probe');
  assert.ok(start > 0 && probe > start && end > probe, 'probe sits inside the dev-only fence');
  assert.equal(MAIN.split('butler:probe').length, 2, 'probe appears once');
  assert.match(MAIN.slice(start, probe), /'update_url' in chrome\.runtime\.getManifest\(\)/);
});

test('strip removes fenced blocks and nothing else', () => {
  const src = 'a();\n  /* @dev-only:start */\n  secret();\n  /* @dev-only:end */\nb();\n';
  assert.equal(strip(src), 'a();\nb();\n');
});

test('release build ships no test hook, no tests and no tooling', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-rel-'));
  build(out);
  const main = fs.readFileSync(path.join(out, 'content', 'main.js'), 'utf8');
  assert.ok(!/butler:probe|data-butler-/.test(main));
  assert.ok(/isTrusted/.test(main), 'isTrusted checks survive the build');
  for (const f of ['test', 'scripts', 'package.json', 'node_modules', 'eslint.config.js']) assert.ok(!fs.existsSync(path.join(out, f)), f + ' shipped');
  assert.ok(fs.existsSync(path.join(out, 'lib', 'teamlog.js')));
  const mf = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  assert.equal(mf.manifest_version, 3);
  fs.rmSync(out, { recursive: true, force: true });
});
