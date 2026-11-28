/* Release build: copies the extension into dist/ without tests or tooling, strips every
 * dev-only block (the butler:probe test hook) and fails if anything dev-only survives.
 * Usage: node scripts/build-release.js [outDir]   (default: dist/butler-extension) */
'use strict';
const fs = require('fs');
const path = require('path');

const SRC = path.resolve(__dirname, '..');
const SHIP = ['manifest.json', 'background.js', 'content', 'lib', 'pages', 'plugins', 'icons'];
const BLOCK = /[ \t]*\/\* @dev-only:start \*\/[\s\S]*?\/\* @dev-only:end \*\/[ \t]*\n?/g;
const FORBIDDEN = [/butler:probe/, /@dev-only/, /data-butler-text/];

function strip(code) { return code.replace(BLOCK, ''); }

function copy(from, to, problems) {
  const st = fs.statSync(from);
  if (st.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) copy(path.join(from, f), path.join(to, f), problems);
    return;
  }
  if (/\.(js|html)$/.test(from)) {
    const out = strip(fs.readFileSync(from, 'utf8'));
    for (const re of FORBIDDEN) if (re.test(out)) problems.push(path.relative(SRC, from) + ' still contains ' + re);
    fs.writeFileSync(to, out);
  } else fs.copyFileSync(from, to);
}

function build(outDir) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const problems = [];
  for (const f of SHIP) copy(path.join(SRC, f), path.join(outDir, f), problems);
  if (problems.length) throw new Error('release build failed:\n  ' + problems.join('\n  '));
  return outDir;
}

module.exports = { build, strip };
if (require.main === module) {
  const out = path.resolve(process.argv[2] || path.join(SRC, 'dist', 'butler-extension'));
  build(out);
  console.log('release build written to ' + out);
}
