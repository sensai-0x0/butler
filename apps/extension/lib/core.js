/* Butler core: profile, trust controller, spacing, timing, ranking and the graph scheduler.
 * Pure logic, no DOM and no chrome.* calls, so it runs in content scripts, the service
 * worker, extension pages and Node unit tests alike. */
(function (root) {
  'use strict';

  const MIN = 60 * 1000;
  const DAY = 24 * 60 * MIN;

  // Hand-written pack v0 (no 20-contributor rule applies to it).
  const WORKFLOWS = {
    W1: { id: 'W1', name: 'Answer to Linear issue', plugin: 'linear', action: 'issue.create', undo: 'archive', base: 0.4 },
    W2: { id: 'W2', name: 'Answer to GitHub issue', plugin: 'github', action: 'issue.create', undo: 'close', base: 0.35 },
    W3: { id: 'W3', name: 'Chat to Google Doc', plugin: 'gdocs', action: 'doc.append', undo: 'deleteRange', base: 0.35 }
  };
  const WF_IDS = Object.keys(WORKFLOWS);

  // Trust controller constants from the technical spec.
  const SIGNAL = { accept: -0.6, ignore: 0.2, dismiss: 0.4, heavyEdit: 0.6, undo: 1.0 };
  const ETA = 0.05;
  const TAU_MIN = 0.3;
  const TAU_MAX = 0.9;
  const TAU_PACK = 0.45;
  const SPACING_START = 2 * MIN;
  const SPACING_MIN = 30 * 1000;
  const SPACING_MAX = 30 * MIN;
  const PAUSE_MS = 7 * DAY;
  const UNDO_WINDOW = 5 * MIN;
  const ESTABLISHED = 20; // responses after which the user's own history dominates
  const TIMING_SAMPLES = 20;
  const MAX_EVENTS = 2000;
  const EVENT_RETENTION = 30 * DAY;

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  function newWorkflowState(tau) {
    return {
      tau: tau == null ? TAU_PACK : tau,
      accepts: 0,
      misses: 0,
      responses: 0,
      undos: 0,
      consecDismiss: 0,
      consecMiss: 0,
      consecAccept: 0,
      undoTimes: [],
      pausedUntil: 0,
      pauseReason: null,
      spacingMs: SPACING_START,
      runs: 0,
      cleanRuns: 0
    };
  }

  function defaultProfile(now) {
    const workflows = {};
    for (const id of WF_IDS) workflows[id] = newWorkflowState();
    return {
      v: 1,
      createdAt: now || Date.now(),
      workflows,
      // Exact timing, device only: ms gaps, most recent last.
      timing: { finishToTrigger: [], shownToAccept: [], copyFirst: [] },
      hints: {},
      coachSeen: false,
      slots: { linearTeamId: null, githubRepo: null },
      global: { snoozeUntil: 0, offSites: [] }
    };
  }

  // Fill in fields that an older stored profile might lack.
  function normalizeProfile(p, now) {
    const d = defaultProfile(now);
    if (!p || p.v !== 1) return d;
    const out = Object.assign({}, d, p);
    out.workflows = Object.assign({}, d.workflows);
    for (const id of WF_IDS) out.workflows[id] = Object.assign(newWorkflowState(), (p.workflows || {})[id] || {});
    out.timing = Object.assign({}, d.timing, p.timing || {});
    out.global = Object.assign({}, d.global, p.global || {});
    out.slots = Object.assign({}, d.slots, p.slots || {});
    out.hints = Object.assign({}, p.hints || {});
    return out;
  }

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function pushSample(arr, v) {
    const a = (arr || []).concat([Math.max(0, Math.round(v))]);
    return a.slice(-TIMING_SAMPLES);
  }

  function quantile(arr, q) {
    if (!arr || !arr.length) return null;
    const s = arr.slice().sort((a, b) => a - b);
    const i = (s.length - 1) * q;
    const lo = Math.floor(i), hi = Math.ceil(i);
    return s[lo] + (s[hi] - s[lo]) * (i - lo);
  }

  /** Apply one response to one workflow. Returns a new profile. */
  function applyResponse(profile, wfId, response, now) {
    now = now || Date.now();
    if (!(response in SIGNAL)) throw new Error('unknown response ' + response);
    const p = clone(profile);
    const w = p.workflows[wfId];
    if (!w) throw new Error('unknown workflow ' + wfId);
    w.tau = clamp(w.tau + ETA * SIGNAL[response], TAU_MIN, TAU_MAX);
    w.responses += 1;

    if (response === 'accept') {
      w.accepts += 1;
      w.runs += 1;
      w.cleanRuns += 1;
      w.consecAccept += 1;
      w.consecMiss = 0;
      w.consecDismiss = 0;
      if (w.consecAccept >= 2) {
        w.spacingMs = clamp(w.spacingMs / 2, SPACING_MIN, SPACING_MAX);
        w.consecAccept = 0;
      }
    } else {
      w.misses += 1;
      w.consecAccept = 0;
      w.consecMiss += 1;
      if (w.consecMiss >= 2) {
        w.spacingMs = clamp(w.spacingMs * 2, SPACING_MIN, SPACING_MAX);
        w.consecMiss = 0;
      }
      if (response === 'dismiss') w.consecDismiss += 1;
      if (response === 'undo') {
        w.undos += 1;
        w.cleanRuns = 0;
        w.undoTimes = (w.undoTimes || []).filter((t) => now - t < 7 * DAY).concat([now]);
      }
      if (w.consecDismiss >= 4) {
        w.pausedUntil = now + PAUSE_MS;
        w.pauseReason = '4 dismissals in a row';
        w.consecDismiss = 0;
      } else if (w.undoTimes.length >= 2) {
        w.pausedUntil = now + PAUSE_MS;
        w.pauseReason = '2 undos in 7 days';
        w.undoTimes = [];
      }
    }
    return p;
  }

  function resumeWorkflow(profile, wfId) {
    const p = clone(profile);
    Object.assign(p.workflows[wfId], { pausedUntil: 0, pauseReason: null, consecDismiss: 0, undoTimes: [] });
    return p;
  }

  function resetWorkflow(profile, wfId) {
    const p = clone(profile);
    p.workflows[wfId] = newWorkflowState();
    return p;
  }

  /** Record exact timing (device only). kind: 'finishToTrigger' | 'shownToAccept'. */
  function recordTiming(profile, kind, ms) {
    const p = clone(profile);
    p.timing[kind] = pushSample(p.timing[kind], ms);
    return p;
  }

  /** Record whether the user copied/selected before acting (1) or acted straight from finish (0). */
  function recordTriggerHabit(profile, copiedFirst) {
    const p = clone(profile);
    p.timing.copyFirst = (p.timing.copyFirst || []).concat([copiedFirst ? 1 : 0]).slice(-TIMING_SAMPLES);
    return p;
  }

  /**
   * When to show the chip, learned from the user's own habit.
   * 'finish': as streaming ends. 'copy': only on copy or selection (reader).
   */
  function triggerPolicy(profile) {
    const habit = (profile.timing && profile.timing.copyFirst) || [];
    const med = quantile(profile.timing && profile.timing.shownToAccept, 0.5);
    if (habit.length < 5) return { mode: 'finish', delayMs: 400, learned: false, medianAcceptMs: med };
    const share = habit.reduce((a, b) => a + b, 0) / habit.length;
    return { mode: share >= 0.6 ? 'copy' : 'finish', delayMs: 400, learned: true, copyShare: share, medianAcceptMs: med };
  }

  /** Context lift from text features. Returns { W1, W2, W3 } priors and reasons. */
  function contextPriors(f) {
    const out = {};
    for (const id of WF_IDS) out[id] = { p: WORKFLOWS[id].base, why: [] };
    if (f.bug) { out.W1.p += 0.15; out.W2.p += 0.1; out.W1.why.push('reads like a bug'); }
    if (f.task) { out.W1.p += 0.2; out.W1.why.push('reads like a task'); }
    if (f.code) { out.W2.p += 0.25; out.W1.p -= 0.05; out.W2.why.push('has a code block'); }
    if (f.error) { out.W2.p += 0.15; out.W2.why.push('mentions an error or stack trace'); }
    if (f.lenBucket >= 3) { out.W3.p += 0.2; out.W3.why.push('long answer'); }
    if (f.headings >= 2) { out.W3.p += 0.1; out.W3.why.push('structured with headings'); }
    if (f.summary) { out.W3.p += 0.15; out.W3.why.push('reads like a summary'); }
    if (f.todos > 0) { out.W1.p += 0.05; out.W3.p += 0.05; }
    for (const id of WF_IDS) out[id].p = clamp(out[id].p, 0.05, 0.95);
    return out;
  }

  /**
   * Rank workflows for an answer. available: { W1: bool, ... }.
   * Returns { show: bool, ranked: [{id, p, tau, why, ownShare}], reason }.
   */
  function rank(profile, features, available, now) {
    now = now || Date.now();
    const priors = contextPriors(features);
    const ranked = [];
    for (const id of WF_IDS) {
      if (!available[id]) continue;
      const w = profile.workflows[id];
      if (w.pausedUntil && w.pausedUntil > now) continue;
      const n = w.accepts + w.misses;
      const own = (w.accepts + 1) / (n + 2);
      const lift = priors[id].p - WORKFLOWS[id].base;
      const ownShare = n / (n + ESTABLISHED / 2); // ~0.67 at 20 responses
      const p = clamp((1 - ownShare) * priors[id].p + ownShare * clamp(own + lift, 0, 1), 0, 1);
      ranked.push({ id, p, tau: w.tau, why: priors[id].why, ownShare, n });
    }
    ranked.sort((a, b) => b.p - a.p);
    if (!ranked.length) return { show: false, ranked, reason: 'no workflow available' };
    const top = ranked[0];
    if (top.p < top.tau) return { show: false, ranked, reason: 'below threshold' };
    return { show: true, ranked, reason: 'ok' };
  }

  function spacingAllows(profile, wfId, lastShownAt, now) {
    if (!lastShownAt) return true;
    return (now || Date.now()) - lastShownAt >= profile.workflows[wfId].spacingMs;
  }

  function explain(cand) {
    const src = cand.n >= ESTABLISHED ? 'Based on your last ' + cand.n + ' responses'
      : cand.n === 0 ? 'Common workflow, not yet learned from you'
        : 'Common workflow, ' + Math.round(cand.ownShare * 100) + '% from your own history';
    return cand.why.length ? src + ' · ' + cand.why.join(', ') : src;
  }

  /**
   * Run a small DAG. nodes: [{ id, plugin, deps: [] }]. exec(node, depResults) -> Promise.
   * Independent nodes run in parallel, capped at maxConcurrent overall and perPlugin per plugin.
   * A failed node marks its dependants as skipped. Returns { [id]: { status, value|error } }.
   */
  function runGraph(nodes, exec, opts) {
    opts = opts || {};
    const maxConcurrent = opts.maxConcurrent || 4;
    const perPlugin = opts.perPlugin || 2;
    const onUpdate = opts.onUpdate || function () {};
    if (nodes.length > 8) return Promise.reject(new Error('graph has more than 8 nodes'));
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const n of nodes) for (const d of n.deps || []) if (!byId.has(d)) return Promise.reject(new Error('unknown dep ' + d));
    // Cycle check (Kahn).
    const indeg = new Map(nodes.map((n) => [n.id, (n.deps || []).length]));
    const q = nodes.filter((n) => !(n.deps || []).length).map((n) => n.id);
    let seen = 0;
    while (q.length) {
      const id = q.shift(); seen++;
      for (const m of nodes) if ((m.deps || []).includes(id)) { indeg.set(m.id, indeg.get(m.id) - 1); if (!indeg.get(m.id)) q.push(m.id); }
    }
    if (seen !== nodes.length) return Promise.reject(new Error('graph has a cycle'));

    const results = {};
    const running = new Set();
    const pluginCount = {};
    return new Promise((resolve) => {
      const pending = new Set(nodes.map((n) => n.id));
      function settle(id, r) {
        results[id] = r; running.delete(id);
        const pl = byId.get(id).plugin;
        if (pl) pluginCount[pl] -= 1;
        onUpdate(id, r);
        pump();
      }
      function pump() {
        // Skip nodes whose deps failed.
        let changed = true;
        while (changed) {
          changed = false;
          for (const id of pending) {
            const n = byId.get(id);
            if ((n.deps || []).some((d) => results[d] && results[d].status !== 'ok')) {
              pending.delete(id); results[id] = { status: 'skipped' }; onUpdate(id, results[id]); changed = true;
            }
          }
        }
        for (const id of Array.from(pending)) {
          if (running.size >= maxConcurrent) break;
          const n = byId.get(id);
          if (!(n.deps || []).every((d) => results[d] && results[d].status === 'ok')) continue;
          if (n.plugin && (pluginCount[n.plugin] || 0) >= perPlugin) continue;
          pending.delete(id); running.add(id);
          if (n.plugin) pluginCount[n.plugin] = (pluginCount[n.plugin] || 0) + 1;
          const deps = {};
          for (const d of n.deps || []) deps[d] = results[d].value;
          onUpdate(id, { status: 'running' });
          Promise.resolve().then(() => exec(n, deps)).then(
            (value) => settle(id, { status: 'ok', value }),
            (err) => settle(id, { status: 'error', error: String((err && err.message) || err) })
          );
        }
        if (!pending.size && !running.size) resolve(results);
      }
      pump();
    });
  }

  /** Typed event with no free text; anything else is dropped. */
  const VERBS = ['view', 'select', 'copy', 'shown', 'chain', 'accept', 'dismiss', 'ignore', 'edit', 'undo', 'finish'];
  function makeEvent(e, now) {
    if (!VERBS.includes(e.verb)) return null;
    const f = e.features || {};
    return {
      v: 1,
      id: (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 8),
      ts: now || Date.now(),
      app: ['chatgpt', 'claude', 'linear', 'github', 'gdocs'].includes(e.app) ? e.app : 'other',
      surface: 'chat.answer',
      verb: e.verb,
      wf: WF_IDS.includes(e.wf) ? e.wf : undefined,
      input: ['key', 'click', 'timeout'].includes(e.input) ? e.input : undefined,
      features: { intent: typeof f.intent === 'string' ? f.intent : undefined, lenBucket: Number.isInteger(f.lenBucket) ? f.lenBucket : undefined }
    };
  }

  function pruneEvents(events, now) {
    now = now || Date.now();
    return (events || []).filter((e) => now - e.ts < EVENT_RETENTION).slice(-MAX_EVENTS);
  }

  const api = {
    WORKFLOWS, WF_IDS, SIGNAL, ETA, TAU_MIN, TAU_MAX, TAU_PACK, SPACING_START, SPACING_MIN, SPACING_MAX,
    UNDO_WINDOW, PAUSE_MS, ESTABLISHED, DAY, MIN,
    defaultProfile, normalizeProfile, applyResponse, resumeWorkflow, resetWorkflow,
    recordTiming, recordTriggerHabit, triggerPolicy, quantile,
    contextPriors, rank, spacingAllows, explain, runGraph, makeEvent, pruneEvents, clamp
  };
  root.ButlerCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
