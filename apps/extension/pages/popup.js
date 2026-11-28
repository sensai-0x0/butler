'use strict';
const $ = (id) => document.getElementById(id);
function call(type, data) {
  return new Promise((resolve) => chrome.runtime.sendMessage(Object.assign({ type }, data || {}), (r) => resolve(r || { ok: false })));
}
const save = (patch) => call('saveSettings', { patch }).then(render);
let s = null;

async function render() {
  const [snap, runs] = await Promise.all([call('snapshot'), call('runs')]);
  if (!snap.ok) return;
  s = snap.data.settings;
  $('mode').textContent = s.dryRun ? 'dry run' : 'live';
  $('dry').textContent = s.dryRun ? 'Go live' : 'Dry run';
  const snoozed = s.snoozeUntil > Date.now();
  $('snooze').textContent = snoozed ? 'Unsnooze' : 'Snooze 1 h';
  $('state').textContent = snoozed ? 'Snoozed until ' + new Date(s.snoozeUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Watching ChatGPT and Claude answers.';
  $('offChatgpt').checked = (s.offSites || []).includes('chatgpt');
  $('offClaude').checked = (s.offSites || []).includes('claude');
  const box = $('runs');
  box.innerHTML = '';
  for (const r of (runs.ok ? runs.data : []).slice(0, 5)) {
    const d = document.createElement('div');
    d.textContent = new Date(r.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · ' + r.steps.map((x) => (x.status === 'ok' ? x.label : '✗ ' + (x.error || x.status))).join(' · ') + (r.undone ? ' · undone' : '');
    if (!r.undone && Date.now() - r.ts < 5 * 60 * 1000) {
      const b = document.createElement('button');
      b.textContent = 'Undo'; b.style.marginLeft = '6px';
      b.addEventListener('click', () => call('undo', { runId: r.runId }).then(render));
      d.appendChild(b);
    }
    box.appendChild(d);
  }
  if (!box.children.length) box.textContent = 'None yet.';
}

$('snooze').addEventListener('click', () => save({ snoozeUntil: s.snoozeUntil > Date.now() ? 0 : Date.now() + 3600 * 1000 }));
$('dry').addEventListener('click', () => save({ dryRun: !s.dryRun }));
function toggleSite(id, on) { const set = new Set(s.offSites || []); if (on) set.add(id); else set.delete(id); save({ offSites: Array.from(set) }); }
$('offChatgpt').addEventListener('change', (e) => toggleSite('chatgpt', e.target.checked));
$('offClaude').addEventListener('change', (e) => toggleSite('claude', e.target.checked));
$('profile').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('pages/profile.html') }));
$('options').addEventListener('click', () => chrome.runtime.openOptionsPage());
render();
