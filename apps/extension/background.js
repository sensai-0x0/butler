/* Butler service worker: single writer for the profile, action runner and undo log.
 * The ranker runs in the content script; this worker handles only writes and actions. */
importScripts('lib/core.js', 'lib/extract.js', 'lib/secrets.js', 'lib/teamlog.js', 'lib/provenance.js', 'plugins/plugins.js');

const C = globalThis.ButlerCore;
const P = globalThis.ButlerPlugins;
const S = globalThis.ButlerSecrets;
const TL = globalThis.ButlerTeamLog;
const PV = globalThis.ButlerProvenance;

const DEFAULT_SETTINGS = {
  dryRun: true,
  ignoreSpacing: true, // demo-friendly; turn off for the spec's 2-minute spacing
  linearTeams: [],
  linearTeamId: null,
  githubRepo: '',
  googleClientId: '',
  gdocsMode: 'fallback', // 'fallback' | 'new' | 'append'
  gdocsDocId: '',
  gdocsDocName: '',
  has: { linear: false, github: false },
  snoozeUntil: 0,
  offSites: [],
  teamExport: false // opt-in dogfood shape log; local only until the user exports it
};
const RUN_RETENTION = 7 * C.DAY;

// ---------- storage helpers (writes are serialised) ----------
let chain = Promise.resolve();
function serial(fn) { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; }

async function load() {
  const d = await chrome.storage.local.get(['profile', 'settings', 'events', 'runs']);
  return {
    profile: C.normalizeProfile(d.profile),
    settings: Object.assign({}, DEFAULT_SETTINGS, d.settings || {}),
    events: d.events || [],
    runs: (d.runs || []).filter((r) => Date.now() - r.ts < RUN_RETENTION)
  };
}

// Team telemetry export (dogfood): only when the user opted in. Shapes and counts only.
async function teamUpdate(fn) {
  return serial(async () => {
    const d = await chrome.storage.local.get(['settings', 'teamLog']);
    if (!(d.settings && d.settings.teamExport) || !d.teamLog) return;
    await chrome.storage.local.set({ teamLog: fn(d.teamLog, Date.now()) });
  });
}

async function logEvent(e) {
  const ev = C.makeEvent(e);
  if (!ev) return;
  const { events } = await load();
  await chrome.storage.local.set({ events: C.pruneEvents(events.concat([ev])) });
}

chrome.runtime.onInstalled.addListener(async (info) => {
  const st = await load();
  await chrome.storage.local.set({ profile: st.profile, settings: st.settings });
  if (info.reason === 'install') chrome.runtime.openOptionsPage();
});

// ---------- actions ----------
async function ctxFor(settings) {
  const secrets = await S.get();
  const google = (await chrome.storage.session.get('google')).google || null;
  return { secrets, settings, google, dryRun: !!settings.dryRun };
}

function availability(settings) {
  return { W1: !!settings.dryRun || !!settings.has.linear, W2: !!settings.dryRun || (!!settings.has.github && !!settings.githubRepo), W3: true };
}

async function run(msg, tabId) {
  const { settings } = await load();
  const ctx = await ctxFor(settings);
  const runId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  // Chained steps all read the same source, so they have no data dependency: they run in parallel.
  const nodes = msg.steps.map((s, i) => ({ id: 's' + i, wf: s.wf, plugin: C.WORKFLOWS[s.wf].plugin, slots: s.slots, deps: s.deps || [] }));
  const send = (id, r) => { if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'runUpdate', runId, id, r: strip(r) }).catch(() => {}); };
  // Provenance matching reads only outputs of earlier runs, so it runs alongside the
  // actions instead of in front of them: it adds no latency to the run.
  const [consumed, results] = await Promise.all([
    provConsume(nodes, Date.now()).catch(() => []),
    C.runGraph(nodes, (n) => P[n.plugin].act(n.slots, ctx), { maxConcurrent: 4, perPlugin: 2, onUpdate: send })
  ]);

  const steps = nodes.map((n) => ({ id: n.id, wf: n.wf, status: results[n.id].status, error: results[n.id].error, value: results[n.id].value }));
  await serial(async () => {
    const st = await load();
    let prov = st.profile.provenance || {};
    for (const c of consumed) prov = PV.observe(prov, c.consumer, c.matches);
    st.profile.provenance = prov;
    for (const s of steps) {
      if (s.value && s.value.saveDoc) Object.assign(st.settings, { gdocsDocId: s.value.saveDoc.id, gdocsDocName: s.value.saveDoc.name });
    }
    // Undo log keeps only handles and labels, never the payload text.
    const rec = { runId, ts: Date.now(), site: msg.site, dryRun: ctx.dryRun, steps: steps.map((s) => ({ id: s.id, wf: s.wf, status: s.status, error: s.error, label: s.value && s.value.label, url: s.value && s.value.url, handle: s.value && s.value.handle })) };
    await chrome.storage.local.set({ runs: st.runs.concat([rec]).slice(-50), settings: st.settings, profile: st.profile });
  });
  await provRecord(steps, Date.now());
  // Exact gap is converted to a coarse bucket inside addRun and never stored.
  await teamUpdate((log, now) => TL.addRun(log, { runId, site: msg.site, trigger: msg.trigger, gapMs: msg.gapMs, steps: steps.map((s) => s.wf), statuses: steps.map((s) => s.status) }, now));
  return { runId, results: steps.map((s) => ({ id: s.id, wf: s.wf, status: s.status, error: s.error, label: s.value && s.value.label, url: s.value && s.value.url })) };
}

// ---------- value provenance (ADR 0010): which step's output feeds a later step ----------
async function provSalt() {
  const d = await chrome.storage.local.get('provSalt');
  if (d.provSalt) return d.provSalt;
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  await chrome.storage.local.set({ provSalt: salt });
  return salt;
}
const nodeKey = (wf) => C.WORKFLOWS[wf].plugin + '.' + C.WORKFLOWS[wf].action;

/** Before the run: does any step's input hold an earlier step's output? Counts only. */
async function provConsume(nodes, now) {
  const salt = await provSalt();
  const table = (await chrome.storage.session.get('prov')).prov || PV.emptyTable();
  return nodes.map((n) => ({ consumer: nodeKey(n.wf), matches: PV.consume(table, nodeKey(n.wf), [n.slots && n.slots.title, n.slots && n.slots.body], salt, now) }));
}

/** After the run: remember hashed outputs of the steps that succeeded (session storage, 30 min). */
async function provRecord(steps, now) {
  const salt = await provSalt();
  let table = (await chrome.storage.session.get('prov')).prov || PV.emptyTable();
  for (const s of steps) if (s.status === 'ok') table = PV.record(table, nodeKey(s.wf), PV.outputsOf(s.value), salt, now);
  await chrome.storage.session.set({ prov: table });
}

function strip(r) { return r && r.value ? { status: r.status, label: r.value.label, url: r.value.url } : r; }

async function undo(runId) {
  const st = await load();
  const rec = runId ? st.runs.find((r) => r.runId === runId) : st.runs.filter((r) => !r.undone).slice(-1)[0];
  if (!rec) return { ok: false, lines: ['Nothing to undo'] };
  if (rec.undone) return { ok: false, lines: ['Already undone'] };
  if (Date.now() - rec.ts > C.UNDO_WINDOW) return { ok: false, lines: ['Undo window (5 minutes) has passed'] };
  const ctx = await ctxFor(st.settings);
  ctx.dryRun = rec.dryRun;
  const lines = [];
  // Reverse order of the graph.
  for (const s of rec.steps.slice().reverse()) {
    if (s.status !== 'ok' || !s.handle) continue;
    try { lines.push(C.WORKFLOWS[s.wf].name + ': ' + (await P[C.WORKFLOWS[s.wf].plugin].undo(s.handle, ctx))); }
    catch (e) { lines.push(C.WORKFLOWS[s.wf].name + ': undo failed, ' + e.message); }
  }
  await serial(async () => {
    const cur = await load();
    let profile = cur.profile;
    const wfs = new Set(rec.steps.map((s) => s.wf));
    for (const wf of wfs) profile = C.applyResponse(profile, wf, 'undo');
    const runs = cur.runs.map((r) => (r.runId === rec.runId ? Object.assign({}, r, { undone: true }) : r));
    const settings = cur.settings;
    for (const s of rec.steps) if (s.handle && s.handle.wasLog && s.status === 'ok') Object.assign(settings, { gdocsDocId: '', gdocsDocName: '' });
    await chrome.storage.local.set({ profile, runs, settings });
  });
  for (const wf of new Set(rec.steps.map((s) => s.wf))) await logEvent({ verb: 'undo', wf, app: rec.site, input: 'key' });
  await teamUpdate((log, now) => { let l = TL.markUndone(log, rec.runId); for (const wf of new Set(rec.steps.map((s) => s.wf))) l = TL.count(l, wf, 'undo', now); return l; });
  return { ok: true, lines };
}

// ---------- message router ----------
const handlers = {
  async snapshot() {
    const st = await load();
    return { profile: st.profile, settings: st.settings, availability: availability(st.settings) };
  },
  async shown(m) {
    await logEvent({ verb: 'shown', wf: m.wf, app: m.site, features: m.features });
    await teamUpdate((log, now) => TL.count(log, m.wf, 'shown', now));
    return true;
  },
  async response(m) {
    await serial(async () => {
      const st = await load();
      let p = C.applyResponse(st.profile, m.wf, m.response);
      if (m.response === 'accept') {
        if (m.shownToAccept != null) p = C.recordTiming(p, 'shownToAccept', m.shownToAccept);
        if (m.finishToTrigger != null) p = C.recordTiming(p, 'finishToTrigger', m.finishToTrigger);
        if (m.copiedFirst != null) p = C.recordTriggerHabit(p, m.copiedFirst);
      }
      if (m.slotChoice) p.slots = Object.assign({}, p.slots, m.slotChoice);
      await chrome.storage.local.set({ profile: p });
    });
    await logEvent({ verb: m.response, wf: m.wf, app: m.site, input: m.input, features: m.features });
    await teamUpdate((log, now) => TL.count(log, m.wf, m.response, now));
    return true;
  },
  async habit(m) {
    // An answer the user copied or selected before acting: a reader habit.
    await serial(async () => {
      const st = await load();
      await chrome.storage.local.set({ profile: C.recordTriggerHabit(st.profile, m.copiedFirst) });
    });
    return true;
  },
  async hint(m) {
    await serial(async () => {
      const st = await load();
      st.profile.hints[m.key] = (st.profile.hints[m.key] || 0) + 1;
      if (m.coach) st.profile.coachSeen = true;
      await chrome.storage.local.set({ profile: st.profile });
    });
    return true;
  },
  run: (m, sender) => run(m, sender.tab && sender.tab.id),
  undo: (m) => undo(m.runId),
  async runs() { return (await load()).runs.slice(-10).reverse(); },
  async saveSettings(m) {
    return serial(async () => {
      const st = await load();
      const s = Object.assign(st.settings, m.patch || {});
      await chrome.storage.local.set({ settings: s });
      return s;
    });
  },
  async saveSecrets(m) {
    const sec = await S.set(m.patch || {});
    await handlers.saveSettings({ patch: { has: { linear: !!sec.linearKey, github: !!sec.githubToken } } });
    return { linear: !!sec.linearKey, github: !!sec.githubToken };
  },
  async linearTeams() {
    const sec = await S.get();
    if (!sec.linearKey) throw new Error('Add a Linear API key first');
    const teams = await P.linear.teams(sec.linearKey);
    const st = await load();
    await handlers.saveSettings({ patch: { linearTeams: teams, linearTeamId: st.settings.linearTeamId || (teams[0] && teams[0].id) || null } });
    return teams;
  },
  async googleConnect() {
    const { settings } = await load();
    await P.gdocs.googleToken({ settings, google: null }, true);
    return true;
  },
  async redirectUrl() { return chrome.identity.getRedirectURL(); },
  async exportAll() {
    const d = await chrome.storage.local.get(null);
    return { exportedAt: new Date().toISOString(), note: 'Butler profile export. Tokens are not included.', profile: d.profile, settings: Object.assign({}, d.settings, { has: undefined }), events: d.events || [], runs: d.runs || [] };
  },
  async teamStatus() {
    const d = await chrome.storage.local.get(['settings', 'teamLog']);
    const log = d.teamLog;
    return { on: !!(d.settings && d.settings.teamExport), runs: log ? log.records.length : 0, shapes: log ? new Set(log.records.map((r) => r.key)).size : 0 };
  },
  async teamSet(m) {
    // Turning the export off deletes the log: nothing lingers that the user no longer agreed to.
    return serial(async () => {
      const st = await load();
      const on = !!m.on;
      const d = await chrome.storage.local.get('teamLog');
      const teamLog = on ? (d.teamLog || Object.assign(TL.defaultLog(), { contributor: TL.newContributorId((n) => crypto.getRandomValues(new Uint8Array(n))) })) : null;
      await chrome.storage.local.set({ settings: Object.assign(st.settings, { teamExport: on }) });
      if (teamLog) await chrome.storage.local.set({ teamLog }); else await chrome.storage.local.remove('teamLog');
      return on;
    });
  },
  async teamExport() {
    const d = await chrome.storage.local.get('teamLog');
    if (!d.teamLog) throw new Error('Team export is off');
    return TL.buildExport(d.teamLog, Date.now());
  },
  async teamClear() {
    // Clearing also rotates the contributor id, so old and new exports cannot be linked.
    return serial(async () => {
      const d = await chrome.storage.local.get('teamLog');
      if (!d.teamLog) return false;
      await chrome.storage.local.set({ teamLog: Object.assign(TL.defaultLog(), { contributor: TL.newContributorId((n) => crypto.getRandomValues(new Uint8Array(n))) }) });
      return true;
    });
  },
  async deleteAll(m) {
    return serial(async () => {
      const { settings } = await load();
      await chrome.storage.local.remove(['profile', 'events', 'runs', 'teamLog', 'provSalt']);
      await chrome.storage.session.remove('prov');
      const keep = m.tokens ? Object.assign({}, DEFAULT_SETTINGS) : Object.assign({}, settings, { gdocsDocId: '', gdocsDocName: '', teamExport: false });
      if (m.tokens) { await S.wipe(); await chrome.storage.session.clear(); }
      await chrome.storage.local.set({ profile: C.defaultProfile(), settings: keep });
      return true;
    });
  },
  async wfAction(m) {
    return serial(async () => {
      const st = await load();
      const p = m.action === 'reset' ? C.resetWorkflow(st.profile, m.wf) : C.resumeWorkflow(st.profile, m.wf);
      await chrome.storage.local.set({ profile: p });
      return true;
    });
  }
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const h = handlers[msg && msg.type];
  if (!h) return false;
  // Only our own pages and content scripts can message us (no externally_connectable).
  Promise.resolve().then(() => h(msg, sender)).then(
    (data) => sendResponse({ ok: true, data }),
    (e) => sendResponse({ ok: false, error: String((e && e.message) || e) })
  );
  return true;
});

chrome.commands && chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd === 'undo-last') await undo();
});
