'use strict';
const $ = (id) => document.getElementById(id);
function call(type, data) {
  return new Promise((resolve) => chrome.runtime.sendMessage(Object.assign({ type }, data || {}), (r) => resolve(r || { ok: false, error: chrome.runtime.lastError && chrome.runtime.lastError.message })));
}
function status(id, text, ok) { const el = $(id); el.textContent = text; el.className = 'status ' + (ok ? 'ok' : 'bad'); }

async function load() {
  const r = await call('snapshot');
  if (!r.ok) return;
  const s = r.data.settings;
  $('dryRun').checked = !!s.dryRun;
  $('ignoreSpacing').checked = !!s.ignoreSpacing;
  $('githubRepo').value = s.githubRepo || '';
  $('googleClientId').value = s.googleClientId || '';
  $('gdocsMode').value = s.gdocsMode || 'fallback';
  $('linearKey').placeholder = s.has.linear ? 'Saved (paste to replace)' : 'lin_api_…';
  $('githubToken').placeholder = s.has.github ? 'Saved (paste to replace)' : 'github_pat_…';
  status('linearStatus', s.has.linear ? 'connected' : 'not connected', s.has.linear);
  status('githubStatus', s.has.github ? 'connected' : 'not connected', s.has.github);
  status('googleStatus', s.googleClientId ? 'client ID set' : 'fallback mode', !!s.googleClientId);
  const sel = $('linearTeam');
  sel.innerHTML = '';
  (s.linearTeams || []).forEach((t) => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.key + ' · ' + t.name; sel.appendChild(o); });
  if (!(s.linearTeams || []).length) sel.innerHTML = '<option value="">Load teams first</option>';
  if (s.linearTeamId) sel.value = s.linearTeamId;
  $('logDoc').textContent = s.gdocsDocId ? 'Appending to: ' + (s.gdocsDocName || s.gdocsDocId) : '';
  const red = await call('redirectUrl');
  if (red.ok) $('redirect').textContent = red.data;
}

const save = (patch) => call('saveSettings', { patch });
$('dryRun').addEventListener('change', (e) => save({ dryRun: e.target.checked }));
$('ignoreSpacing').addEventListener('change', (e) => save({ ignoreSpacing: e.target.checked }));
$('githubRepo').addEventListener('change', (e) => save({ githubRepo: e.target.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '') }).then(load));
$('gdocsMode').addEventListener('change', (e) => save({ gdocsMode: e.target.value }));
$('linearTeam').addEventListener('change', (e) => save({ linearTeamId: e.target.value || null }));

$('saveLinear').addEventListener('click', async () => {
  const v = $('linearKey').value.trim();
  if (v) await call('saveSecrets', { patch: { linearKey: v } });
  $('linearKey').value = '';
  const r = await call('linearTeams');
  if (!r.ok) status('linearStatus', r.error, false);
  await load();
  if (r.ok) status('linearStatus', r.data.length + ' team(s) loaded', true);
});
$('saveGithub').addEventListener('click', async () => {
  const v = $('githubToken').value.trim();
  if (v) await call('saveSecrets', { patch: { githubToken: v } });
  $('githubToken').value = '';
  await load();
});
$('connectGoogle').addEventListener('click', async () => {
  await save({ googleClientId: $('googleClientId').value.trim() });
  const r = await call('googleConnect');
  await load();
  status('googleStatus', r.ok ? 'signed in' : r.error, r.ok);
});
load();
