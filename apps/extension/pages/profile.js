'use strict';
const C = globalThis.ButlerCore;
const $ = (id) => document.getElementById(id);
function call(type, data) {
  return new Promise((resolve) => chrome.runtime.sendMessage(Object.assign({ type }, data || {}), (r) => resolve(r || { ok: false })));
}
const fmtMs = (ms) => (ms == null ? '–' : ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s');
const fmtGap = (ms) => (ms >= 60000 ? Math.round(ms / 60000) + ' min' : Math.round(ms / 1000) + ' s');
const when = (ts) => new Date(ts).toLocaleString();
function cell(tr, text) { const td = document.createElement('td'); td.textContent = text; tr.appendChild(td); return td; }

async function renderInner() {
  const [snap, exp, runs] = await Promise.all([call('snapshot'), call('exportAll'), call('runs')]);
  if (!snap.ok) return;
  const p = snap.data.profile;
  const tb = $('wf').querySelector('tbody');
  tb.innerHTML = '';
  for (const id of C.WF_IDS) {
    const w = p.workflows[id];
    const tr = document.createElement('tr');
    cell(tr, C.WORKFLOWS[id].name);
    cell(tr, String(w.responses));
    const n = w.accepts + w.misses;
    cell(tr, n ? w.accepts + ' (' + Math.round((100 * w.accepts) / n) + '%)' : '–');
    cell(tr, String(w.undos));
    cell(tr, w.tau.toFixed(2) + (w.tau < 0.45 ? ' · bolder' : w.tau > 0.6 ? ' · quieter' : ''));
    cell(tr, fmtGap(w.spacingMs));
    const paused = w.pausedUntil > Date.now();
    cell(tr, paused ? 'Paused until ' + new Date(w.pausedUntil).toLocaleDateString() + ' (' + w.pauseReason + ')' : 'Active');
    const td = cell(tr, '');
    if (paused) td.appendChild(btn('Turn back on', () => call('wfAction', { wf: id, action: 'resume' }).then(render)));
    td.appendChild(btn('Reset', () => call('wfAction', { wf: id, action: 'reset' }).then(render)));
    tb.appendChild(tr);
  }

  const pol = C.triggerPolicy(p);
  const t = p.timing;
  $('timing').innerHTML = '';
  const lines = [
    'Chip appears: ' + (pol.mode === 'copy' ? 'when you copy or select (you read first)' : 'as the answer finishes') + (pol.learned ? ' · learned from your last ' + t.copyFirst.length + ' answers (' + Math.round(pol.copyShare * 100) + '% copy first)' : ' · default until 5 answers are seen'),
    'Shown to accept: median ' + fmtMs(C.quantile(t.shownToAccept, 0.5)) + ', p80 ' + fmtMs(C.quantile(t.shownToAccept, 0.8)) + ' (' + t.shownToAccept.length + ' samples)',
    'Answer finished to chip: median ' + fmtMs(C.quantile(t.finishToTrigger, 0.5)) + ' (' + t.finishToTrigger.length + ' samples)'
  ];
  for (const l of lines) { const d = document.createElement('p'); d.className = 'help'; d.textContent = l; $('timing').appendChild(d); }

  const ev = (exp.ok ? exp.data.events : []).slice(-30).reverse();
  const etb = $('events').querySelector('tbody');
  etb.innerHTML = '';
  for (const e of ev) {
    const tr = document.createElement('tr');
    [when(e.ts), e.app, e.verb, e.wf ? C.WORKFLOWS[e.wf].name : '', e.input || '', (e.features && e.features.intent) || ''].forEach((x) => cell(tr, x));
    etb.appendChild(tr);
  }
  if (!ev.length) etb.innerHTML = '<tr><td colspan="6">No events yet.</td></tr>';

  const rtb = $('runs').querySelector('tbody');
  rtb.innerHTML = '';
  for (const r of runs.ok ? runs.data : []) {
    const tr = document.createElement('tr');
    cell(tr, when(r.ts) + (r.dryRun ? ' · dry run' : ''));
    cell(tr, r.steps.map((s) => (s.status === 'ok' ? '✓ ' + s.label : '✗ ' + C.WORKFLOWS[s.wf].name + ': ' + (s.error || s.status))).join(' · '));
    const td = cell(tr, r.undone ? 'undone' : '');
    if (!r.undone && Date.now() - r.ts < C.UNDO_WINDOW) td.appendChild(btn('Undo', () => call('undo', { runId: r.runId }).then(render)));
    rtb.appendChild(tr);
  }
  if (!rtb.children.length) rtb.innerHTML = '<tr><td colspan="3">No runs yet.</td></tr>';

  const bytes = exp.ok ? new Blob([JSON.stringify(exp.data)]).size : 0;
  $('size').textContent = 'Stored profile: ' + (bytes / 1024).toFixed(1) + ' KB · events kept 30 days · undo log 7 days.';
}

function render() { return renderInner().catch((e) => { console.error('Butler profile render failed:', e); $('size').textContent = 'Could not render: ' + e.message; }); }

function btn(label, fn) { const b = document.createElement('button'); b.textContent = label; b.style.marginRight = '6px'; b.addEventListener('click', fn); return b; }

$('export').addEventListener('click', async () => {
  const r = await call('exportAll');
  const url = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'butler-profile-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

let armed = false;
$('delete').addEventListener('click', async () => {
  if (!armed) { armed = true; $('delete').textContent = 'Click again to delete'; setTimeout(() => { armed = false; $('delete').textContent = 'Delete everything'; }, 4000); return; }
  armed = false;
  await call('deleteAll', { tokens: $('alsoTokens').checked });
  $('delete').textContent = 'Deleted';
  setTimeout(() => { $('delete').textContent = 'Delete everything'; }, 2000);
  render();
});

chrome.storage.onChanged.addListener(() => render());
render();
