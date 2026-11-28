/* Headless load test: loads the unpacked extension in Chromium, serves fake ChatGPT and Claude
 * pages (route interception, no real network), and drives the chip with the keyboard in dry run. */
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const { chromium } = require('playwright');
const TL = require('../lib/teamlog.js');

const EXT = path.resolve(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('  ok  ' + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHATGPT = `<!doctype html><html><body style="background:#212121;color:#eee">
<main><div id="thread"><div data-message-author-role="user">My app crashes</div></div>
<form><textarea id="prompt"></textarea></form></main>
<script>
window.stream = async (chunks) => {
  const btn = document.createElement('button'); btn.setAttribute('data-testid','stop-button'); document.body.appendChild(btn);
  const m = document.createElement('div'); m.setAttribute('data-message-author-role','assistant'); document.getElementById('thread').appendChild(m);
  for (const c of chunks) { m.insertAdjacentHTML('beforeend', c); await new Promise(r => setTimeout(r, 60)); }
  btn.remove();
};
</script></body></html>`;

const CLAUDE = `<!doctype html><html><head><title>Research chat - Claude</title></head><body style="background:#faf9f5">
<div id="thread"><div data-is-streaming="false"><div class="font-claude-response"><p>Old answer that should not trigger anything at all.</p></div></div></div>
<script>
window.stream = async (chunks) => {
  const w = document.createElement('div'); w.setAttribute('data-is-streaming','true');
  const m = document.createElement('div'); m.className = 'font-claude-response'; w.appendChild(m);
  document.getElementById('thread').appendChild(w);
  for (const c of chunks) { m.insertAdjacentHTML('beforeend', c); await new Promise(r => setTimeout(r, 60)); }
  w.setAttribute('data-is-streaming','false');
};
</script></body></html>`;

async function probe(page) {
  return page.evaluate(() => {
    document.documentElement.dispatchEvent(new Event('butler:probe'));
    const d = document.documentElement;
    return { state: d.getAttribute('data-butler-state'), text: d.getAttribute('data-butler-text'), latency: d.getAttribute('data-butler-latency') };
  });
}
async function waitState(page, want, ms) {
  const end = Date.now() + (ms || 5000);
  let p;
  while (Date.now() < end) { p = await probe(page); if (p.state === want) return p; await sleep(100); }
  throw new Error('timed out waiting for state ' + want + ', last: ' + JSON.stringify(p));
}

(async () => {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-e2e-'));
  const ctx = await chromium.launchPersistentContext(user, {
    headless: true,
    channel: 'chromium',
    deviceScaleFactor: 2,
    viewport: { width: 1100, height: 760 },
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT]
  });
  const SHOTS = process.env.BUTLER_SHOTS;
  const external = [];
  const apiCalls = [];
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('chrome-extension://')) return route.continue();
    if (u.startsWith('https://chatgpt.com/')) return route.fulfill({ contentType: 'text/html', body: CHATGPT });
    if (u.startsWith('https://claude.ai/')) return route.fulfill({ contentType: 'text/html', body: CLAUDE });
    if (u === 'https://api.linear.app/graphql') {
      const body = JSON.parse(route.request().postData());
      apiCalls.push({ u, auth: route.request().headers().authorization, body });
      const data = /issueCreate/.test(body.query) ? { issueCreate: { success: true, issue: { id: 'iss1', identifier: 'MOB-482', url: 'https://linear.app/x/issue/MOB-482' } } }
        : /issueArchive/.test(body.query) ? { issueArchive: { success: true } } : { teams: { nodes: [{ id: 'team1', key: 'MOB', name: 'Mobile' }] } };
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data }) });
    }
    if (u.startsWith('https://api.github.com/repos/acme/api-server/issues')) {
      apiCalls.push({ u, method: route.request().method(), auth: route.request().headers().authorization, body: JSON.parse(route.request().postData() || '{}') });
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ number: 77, html_url: 'https://github.com/acme/api-server/issues/77' }) });
    }
    external.push(u);
    return route.abort();
  });
  const errors = [];
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  sw.on('console', (m) => { if (m.type() === 'error') errors.push('sw: ' + m.text()); });
  const extId = sw.url().split('/')[2];
  console.log('extension loaded:', extId);
  await sleep(500);
  for (const p of ctx.pages()) if (p.url().includes('options.html')) await p.close(); // onInstalled opens options

  console.log('Team export: opt in from Settings');
  const setup = await ctx.newPage();
  await setup.goto('chrome-extension://' + extId + '/pages/options.html');
  await sleep(300);
  assert(!(await setup.isChecked('#teamExport')), 'team export is off by default');
  assert(!(await sw.evaluate(() => chrome.storage.local.get('teamLog'))).teamLog, 'no team log before opting in');
  await setup.check('#teamExport');
  await sleep(300);
  await setup.close();

  console.log('ChatGPT: code answer -> GitHub chip, preview, chain, run, undo');
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('page: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto('https://chatgpt.com/c/test');
  await sleep(800);
  assert((await probe(page)).state === 'hidden', 'no chip on page load');
  await page.evaluate(() => window.stream([
    '<p>The <code>TypeError: Cannot read properties of undefined</code> comes from the parser.</p>',
    '<pre><code class="language-js">const x = obj?.items ?? [];</code></pre>',
    '<p>Steps to reproduce: open the app and the login fails.</p>'
  ]));
  let p = await waitState(page, 'chip');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'chip.png') });
  assert(/GitHub issue/.test(p.text), 'chip suggests GitHub for an error with code: "' + p.text.split('\n')[0] + '"');
  assert(/Tab to see it/.test(p.text), 'first chip shows the coach mark');
  assert(Number(p.latency) <= 50, 'rank+render latency ' + p.latency + ' ms (budget 50 ms)');
  await page.keyboard.press('Tab');
  p = await waitState(page, 'preview');
  assert(/Why this\?/.test(p.text) && /dry run/.test(p.text), 'preview shows "Why this?" and dry-run tag');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'preview.png') });
  await page.keyboard.press('Shift+Tab');
  p = await waitState(page, 'menu');
  assert(/Add a step/.test(p.text), 'Shift+Tab opens "Add a step"');
  await page.keyboard.press('Alt+1');
  p = await waitState(page, 'preview');
  assert(/Run 2 steps/.test(p.text) && /parallel/.test(p.text), 'chained preview with 2 parallel steps: ' + p.text.replace(/\n/g, ' | '));
  const t0 = Date.now();
  await page.keyboard.press('Tab');
  p = await waitState(page, 'receipt', 4000);
  const dt = Date.now() - t0;
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'receipt.png') });
  assert(/✓/.test(p.text) && (p.text.match(/✓/g) || []).length === 2, 'receipt shows both steps done');
  assert(dt < 800, 'two dry-run steps (350 ms + 450 ms) ran in parallel: ' + dt + ' ms');
  await page.keyboard.press('Alt+KeyZ');
  await sleep(600);
  p = await probe(page);
  assert(/Undo/.test(p.text) && /dry run/.test(p.text), 'Alt+Z undid the run: ' + p.text.replace(/\n/g, ' | '));

  const st = await sw.evaluate(() => chrome.storage.local.get(null));
  assert(st.profile.workflows.W2.accepts === 1 && st.profile.workflows.W2.undos === 1, 'profile recorded accept and undo for W2');
  assert(Math.abs(st.profile.workflows.W2.tau - (0.45 - 0.03 + 0.05)) < 1e-9, 'tau moved -0.03 then +0.05: ' + st.profile.workflows.W2.tau);
  assert(st.runs.length === 1 && st.runs[0].undone, 'undo log has one undone run');
  const blob = JSON.stringify(st);
  assert(!/Cannot read properties|obj\?\.items|Steps to reproduce/.test(blob), 'no answer text in stored profile, events or runs');
  assert(st.events.every((e) => !('text' in e)), st.events.length + ' typed events, no text field');
  assert(st.teamLog.records.length === 1, 'team log recorded the run');
  const tr = st.teamLog.records[0];
  assert(tr.outcome === 'undone' && tr.key === 'chatgpt.finish > github.issue.create | linear.issue.create @<10s', 'team record is the content-free shape, marked undone: ' + tr.key);
  assert(st.teamLog.counts[TL.isoWeek(Date.now())].W2.accept === 1 && st.teamLog.counts[TL.isoWeek(Date.now())].W2.undo === 1, 'team counts recorded accept and undo');

  console.log('Claude: long summary -> Doc chip, Esc dismiss');
  const c = await ctx.newPage();
  c.on('pageerror', (e) => errors.push('page: ' + e.message));
  await c.goto('https://claude.ai/chat/abc');
  await sleep(800);
  assert((await probe(c)).state === 'hidden', 'old Claude answer does not trigger');
  await c.evaluate(() => window.stream(['<h2>Summary</h2>', '<p>' + 'In summary, the key points of the research are these. '.repeat(40) + '</p>', '<h2>Next</h2><ul><li>TODO: write the intro</li></ul>']));
  p = await waitState(c, 'chip');
  assert(/docs\.new|Google Doc/.test(p.text), 'chip suggests Chat to Google Doc: "' + p.text.split('\n')[0] + '"');
  await c.evaluate(() => {
    for (const key of ['Tab', 'Tab', 'Escape']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', altKey: true, bubbles: true }));
  });
  await sleep(300);
  assert((await probe(c)).state === 'chip', 'page-synthesised Tab, Esc and Alt+Z are ignored (isTrusted)');
  await c.keyboard.press('Escape');
  await sleep(300);
  assert((await probe(c)).state === 'hidden', 'Esc dismisses the chip');
  const st2 = await sw.evaluate(() => chrome.storage.local.get('profile'));
  assert(st2.profile.workflows.W3.misses === 1 && Math.abs(st2.profile.workflows.W3.tau - 0.47) < 1e-9, 'dismiss recorded, W3 tau 0.47');

  console.log('Ignore: 8 s with no interaction');
  await page.bringToFront();
  await page.evaluate(() => window.stream(['<p>Here is the fix plan. TODO: implement the cache and add acceptance criteria for the task.</p>']));
  p = await waitState(page, 'chip');
  await sleep(8600);
  assert((await probe(page)).state === 'hidden', 'chip fades after 8 s');
  const st3 = await sw.evaluate(() => chrome.storage.local.get('profile'));
  const ign = st3.profile.workflows[Object.keys(st3.profile.workflows).find((k) => st3.profile.workflows[k].misses > 0 && k !== 'W3') || 'W1'];
  assert(ign.misses >= 1, 'ignore recorded as a weak miss');

  console.log('Extension pages');
  for (const pg of ['pages/options.html', 'pages/profile.html', 'pages/popup.html']) {
    const e = await ctx.newPage();
    const errs = [];
    e.on('pageerror', (x) => errs.push(x.message));
    e.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await e.goto('chrome-extension://' + extId + '/' + pg);
    await sleep(500);
    assert(!errs.length, pg + ' renders without errors' + (errs.length ? ': ' + errs.join('; ') : ''));
    if (pg.includes('profile')) {
      await e.waitForSelector('#wf tbody tr', { timeout: 5000 }).catch(async () => console.log('size:', await e.textContent('#size'), errs));
      const rows = await e.locator('#wf tbody tr').count();
      assert(rows === 3, 'profile page lists 3 workflows (' + rows + ')');
      await e.click('#delete'); await e.click('#delete');
      await sleep(400);
      const after = await sw.evaluate(() => chrome.storage.local.get(null));
      assert(after.profile.workflows.W2.responses === 0 && !(after.events || []).length, 'Delete everything wipes the profile and events');
      assert(!after.teamLog && !after.settings.teamExport, 'Delete everything also deletes the team log and turns the export off');
    }
    await e.close();
  }

  console.log('Live mode against mocked Linear and GitHub APIs');
  const opt = await ctx.newPage();
  await opt.goto('chrome-extension://' + extId + '/pages/options.html');
  const msg = (m) => opt.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
  await msg({ type: 'saveSecrets', patch: { linearKey: 'lin_api_TEST', githubToken: 'github_pat_TEST' } });
  const teams = await msg({ type: 'linearTeams' });
  assert(teams.ok && teams.data[0].key === 'MOB', 'Linear teams loaded through the API');
  await msg({ type: 'saveSettings', patch: { dryRun: false, githubRepo: 'acme/api-server' } });
  await msg({ type: 'teamSet', on: true });
  const stored = JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null)));
  assert(!/lin_api_TEST|github_pat_TEST/.test(stored), 'tokens are not in chrome.storage (content scripts cannot read them)');
  await page.bringToFront();
  await page.evaluate(() => window.stream(['<p>TypeError: boom in the parser.</p><pre><code>x()</code></pre>']));
  await waitState(page, 'chip');
  await page.keyboard.press('Tab'); await waitState(page, 'preview');
  await page.keyboard.press('Shift+Tab'); await waitState(page, 'menu');
  await page.keyboard.press('Alt+1'); await waitState(page, 'preview');
  await page.keyboard.press('Tab');
  p = await waitState(page, 'receipt', 5000);
  assert(/MOB-482 created/.test(p.text) && /#77 created in acme\/api-server/.test(p.text), 'live receipt: ' + p.text.replace(/\n/g, ' | '));
  const gh = apiCalls.find((c) => c.u.endsWith('/issues') && c.method === 'POST');
  assert(gh && gh.auth === 'Bearer github_pat_TEST' && gh.body.title && /From ChatGPT: https:\/\/chatgpt\.com\/c\/test/.test(gh.body.body), 'GitHub issue POST has auth, title and chat link');
  const lc = apiCalls.find((c) => /issueCreate/.test(c.body.query || ''));
  assert(lc && lc.auth === 'lin_api_TEST' && lc.body.variables.input.teamId === 'team1', 'Linear issueCreate has key and team');
  await page.keyboard.press('Alt+KeyZ');
  await sleep(800);
  assert(apiCalls.some((c) => c.method === 'PATCH' && c.body.state === 'closed') && apiCalls.some((c) => /issueArchive/.test(c.body.query || '')), 'undo closed the GitHub issue and archived the Linear issue');

  console.log('Provenance: a later step whose input holds an earlier output');
  await page.evaluate(() => window.stream(['<p>TypeError: still failing in the parser, tracked in https://linear.app/x/issue/MOB-482.</p><pre><code>x()</code></pre>']));
  await waitState(page, 'chip');
  await page.keyboard.press('Tab'); await waitState(page, 'preview');
  await page.keyboard.press('Tab');
  p = await waitState(page, 'receipt', 5000);
  const pst = await sw.evaluate(async () => ({ local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(null) }));
  const edge = (pst.local.profile.provenance || {})['linear.issue.create>github.issue.create'];
  assert(edge && edge.linked === 1 && edge.seen === 1, 'GitHub step linked to the Linear issue it quoted: ' + JSON.stringify(pst.local.profile.provenance));
  assert(!/MOB-482|linear\.app|api-server/.test(JSON.stringify(pst.session.prov)), 'provenance table holds hashes only');
  assert(!/MOB-482|linear\.app/.test(JSON.stringify(pst.local.profile)), 'profile holds no ids or links');
  await opt.close();

  console.log('Team export: export, validate, opt out');
  const tx = await ctx.newPage();
  await tx.goto('chrome-extension://' + extId + '/pages/options.html');
  await sleep(300);
  const exp = await tx.evaluate(() => new Promise((r) => chrome.runtime.sendMessage({ type: 'teamExport' }, r)));
  assert(exp.ok && !TL.validateExport(exp.data).length, 'export passes the strict validator');
  const ej = JSON.stringify(exp.data);
  assert(!/runId|TypeError|boom|acme|MOB|https?:/.test(ej), 'export holds no run ids, text, repos, teams or links');
  assert(exp.data.records.length === 2 && exp.data.records[0].outcome === 'undone', 'export has the live runs, the first marked undone (' + exp.data.records.length + ')');
  await tx.click('#teamPreview');
  assert(/butler\.team-export/.test(await tx.textContent('#teamJson')), '"See exactly what is exported" shows the file');
  await tx.uncheck('#teamExport');
  await sleep(300);
  assert(!(await sw.evaluate(() => chrome.storage.local.get('teamLog'))).teamLog, 'opting out deletes the team log');
  await tx.close();

  assert(!external.length, 'no network requests outside the fixtures: ' + JSON.stringify(external));
  assert(!errors.length, 'no console or page errors' + (errors.length ? ': ' + errors.join('; ') : ''));
  await ctx.close();
  console.log('E2E PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
