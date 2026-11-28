/* Butler team telemetry export (dogfood). Opt-in, local only, off by default.
 *
 * Records the SHAPE of each run (trigger, plugin actions, edges, one coarse timing
 * bucket per edge) and per-workflow response counts. It never records answer text,
 * titles, ids, URLs, teams, repos or exact times. Nothing leaves the device until the
 * user presses "Export" and hands the file over themselves.
 *
 * Pure logic: no DOM and no chrome.* calls, so the pack builder in tools/ reuses the
 * same schema and validator in Node. */
(function (root) {
  'use strict';

  const KIND = 'butler.team-export';
  const VERSION = 1;
  const BUCKETS = ['<10s', '10-60s', '1-10m', '>10m'];
  const TRIGGER_APPS = ['chatgpt', 'claude'];
  const TRIGGER_VERBS = ['finish', 'copy', 'select'];
  const OUTCOMES = ['ok', 'partial', 'failed', 'undone'];
  const RESPONSES = ['shown', 'accept', 'dismiss', 'ignore', 'undo'];
  // Action types the client knows (spec validation rule 5). A pack may use only these.
  const ACTIONS = { linear: ['issue.create'], github: ['issue.create'], gdocs: ['doc.append'] };
  const WF_ACTION = { W1: ['linear', 'issue.create'], W2: ['github', 'issue.create'], W3: ['gdocs', 'doc.append'] };
  const MAX_RECORDS = 5000;
  const RETENTION_WEEKS = 8;
  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

  /** The only timing that is ever written to the team log. */
  function gapBucket(ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return null;
    if (ms < 10e3) return '<10s';
    if (ms < 60e3) return '10-60s';
    if (ms < 600e3) return '1-10m';
    return '>10m';
  }

  /** ISO week, e.g. '2026-W48'. Coarse on purpose: no day or time of day. */
  function isoWeek(now) {
    const d = new Date(now);
    const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const day = new Date(t).getUTCDay() || 7;
    const thu = new Date(t + (4 - day) * 864e5);
    const y = thu.getUTCFullYear();
    const wk = Math.ceil(((thu - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
    return y + '-W' + String(wk).padStart(2, '0');
  }

  function weekIndex(week) {
    const m = /^(\d{4})-W(\d{2})$/.exec(week || '');
    return m ? +m[1] * 53 + +m[2] : -1;
  }

  /**
   * Shape of one run, in the spec's WorkflowGraph form with all content removed.
   * steps: ['W2', 'W1'] (chained steps read the same answer, so each has one edge from
   * the source). gapMs: answer finish (or chip shown) to run, converted to a bucket here.
   */
  function shapeOf(run) {
    const app = TRIGGER_APPS.includes(run.site) ? run.site : null;
    const verb = TRIGGER_VERBS.includes(run.trigger) ? run.trigger : null;
    if (!app || !verb) return null;
    const steps = (run.steps || []).filter((wf) => WF_ACTION[wf]);
    if (!steps.length || steps.length !== (run.steps || []).length || steps.length > 4) return null;
    const gap = gapBucket(run.gapMs) || '<10s';
    // Canonical node order: by plugin.action, so a chain picked in any order hashes the same.
    const acts = steps.map((wf) => WF_ACTION[wf][0] + '.' + WF_ACTION[wf][1]).sort();
    const nodes = [{ id: 'n0', kind: 'source' }].concat(acts.map((a, i) => {
      const dot = a.indexOf('.');
      return { id: 'n' + (i + 1), kind: 'action', plugin: a.slice(0, dot), action: a.slice(dot + 1) };
    }));
    // Steps without data dependencies all hang off the source with the same gap.
    const edges = nodes.slice(1).map((n) => ({ from: 'n0', to: n.id, port: 'answer', gap }));
    return { trigger: { app, verb }, nodes, edges };
  }

  /** Canonical, content-free key: 'chatgpt.finish > github.issue.create | linear.issue.create @<10s'. */
  function shapeKey(shape) {
    const acts = shape.nodes.filter((n) => n.kind === 'action').map((n) => n.plugin + '.' + n.action);
    const gaps = Array.from(new Set(shape.edges.map((e) => e.gap)));
    return shape.trigger.app + '.' + shape.trigger.verb + ' > ' + acts.join(' | ') + ' @' + gaps.join(',');
  }

  function outcomeOf(statuses) {
    const ok = statuses.filter((s) => s === 'ok').length;
    return ok === statuses.length ? 'ok' : ok ? 'partial' : 'failed';
  }

  function emptyCounts() {
    const c = {};
    for (const wf of Object.keys(WF_ACTION)) { c[wf] = {}; for (const r of RESPONSES) c[wf][r] = 0; }
    return c;
  }

  function defaultLog() {
    return { v: VERSION, contributor: null, records: [], counts: {} };
  }

  function prune(log, now) {
    const min = weekIndex(isoWeek(now - RETENTION_WEEKS * WEEK_MS));
    const records = log.records.filter((r) => weekIndex(r.week) >= min).slice(-MAX_RECORDS);
    const counts = {};
    for (const w of Object.keys(log.counts)) if (weekIndex(w) >= min) counts[w] = log.counts[w];
    return Object.assign({}, log, { records, counts });
  }

  /** Add one run. runId is kept locally only so an undo can flip the outcome; export drops it. */
  function addRun(log, run, now) {
    const shape = shapeOf(run);
    if (!shape) return log;
    const rec = { week: isoWeek(now), key: shapeKey(shape), shape, outcome: outcomeOf(run.statuses || []), runId: String(run.runId || '') };
    return prune(Object.assign({}, log, { records: log.records.concat([rec]) }), now);
  }

  function markUndone(log, runId) {
    if (!runId) return log;
    return Object.assign({}, log, { records: log.records.map((r) => (r.runId === runId ? Object.assign({}, r, { outcome: 'undone' }) : r)) });
  }

  function count(log, wf, response, now) {
    if (!WF_ACTION[wf] || !RESPONSES.includes(response)) return log;
    const week = isoWeek(now);
    const counts = Object.assign({}, log.counts);
    counts[week] = counts[week] ? JSON.parse(JSON.stringify(counts[week])) : emptyCounts();
    counts[week][wf][response] += 1;
    return prune(Object.assign({}, log, { counts }), now);
  }

  /** A random, rotatable id so the pack builder can count distinct contributors. Not tied to any account. */
  function newContributorId(rand) {
    const bytes = rand(16);
    return 'c_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function buildExport(log, now) {
    const v = validateLog(log);
    if (v.length) throw new Error('team log failed validation: ' + v[0]);
    return {
      kind: KIND,
      v: VERSION,
      contributor: log.contributor,
      exportedWeek: isoWeek(now),
      records: log.records.map((r) => ({ week: r.week, key: r.key, shape: r.shape, outcome: r.outcome })),
      counts: log.counts
    };
  }

  // ---------- strict validation: every field must be from a closed vocabulary ----------
  function keysExactly(o, allowed, at, errs) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) { errs.push(at + ' is not an object'); return false; }
    for (const k of Object.keys(o)) if (!allowed.includes(k)) errs.push(at + ' has unexpected field "' + k + '"');
    return true;
  }

  function validateShape(s, at, errs) {
    if (!keysExactly(s, ['trigger', 'nodes', 'edges'], at, errs)) return;
    if (keysExactly(s.trigger, ['app', 'verb'], at + '.trigger', errs)) {
      if (!TRIGGER_APPS.includes(s.trigger.app)) errs.push(at + '.trigger.app not allowed');
      if (!TRIGGER_VERBS.includes(s.trigger.verb)) errs.push(at + '.trigger.verb not allowed');
    }
    if (!Array.isArray(s.nodes) || s.nodes.length < 2 || s.nodes.length > 5) { errs.push(at + '.nodes must hold 2 to 5 nodes'); return; }
    const ids = new Set();
    s.nodes.forEach((n, i) => {
      const nat = at + '.nodes[' + i + ']';
      if (!/^n[0-4]$/.test(n && n.id)) errs.push(nat + '.id not allowed');
      ids.add(n && n.id);
      if (i === 0) { if (keysExactly(n, ['id', 'kind'], nat, errs) && n.kind !== 'source') errs.push(nat + ' must be the source'); return; }
      if (!keysExactly(n, ['id', 'kind', 'plugin', 'action'], nat, errs)) return;
      if (n.kind !== 'action') errs.push(nat + '.kind not allowed');
      if (!ACTIONS[n.plugin] || !ACTIONS[n.plugin].includes(n.action)) errs.push(nat + ' uses an unknown action type');
    });
    if (!Array.isArray(s.edges)) { errs.push(at + '.edges is not a list'); return; }
    s.edges.forEach((e, i) => {
      const eat = at + '.edges[' + i + ']';
      if (!keysExactly(e, ['from', 'to', 'port', 'gap'], eat, errs)) return;
      if (!ids.has(e.from) || !ids.has(e.to)) errs.push(eat + ' points at an unknown node');
      if (e.port !== 'answer') errs.push(eat + '.port not allowed');
      if (!BUCKETS.includes(e.gap)) errs.push(eat + '.gap is not a coarse bucket');
    });
  }

  function validateCounts(counts, errs) {
    if (!keysExactly(counts, Object.keys(counts || {}), 'counts', errs)) return;
    for (const w of Object.keys(counts)) {
      if (weekIndex(w) < 0) errs.push('counts week "' + w + '" is not an ISO week');
      if (!keysExactly(counts[w], Object.keys(WF_ACTION), 'counts.' + w, errs)) continue;
      for (const wf of Object.keys(counts[w])) {
        if (!keysExactly(counts[w][wf], RESPONSES, 'counts.' + w + '.' + wf, errs)) continue;
        for (const r of Object.keys(counts[w][wf])) if (!Number.isInteger(counts[w][wf][r]) || counts[w][wf][r] < 0) errs.push('counts.' + w + '.' + wf + '.' + r + ' is not a count');
      }
    }
  }

  function validateRecord(r, at, errs, local) {
    if (!keysExactly(r, local ? ['week', 'key', 'shape', 'outcome', 'runId'] : ['week', 'key', 'shape', 'outcome'], at, errs)) return;
    if (weekIndex(r.week) < 0) errs.push(at + '.week is not an ISO week');
    if (!OUTCOMES.includes(r.outcome)) errs.push(at + '.outcome not allowed');
    validateShape(r.shape, at + '.shape', errs);
    if (!errs.length && r.key !== shapeKey(r.shape)) errs.push(at + '.key does not match its shape');
  }

  function validateLog(log) {
    const errs = [];
    if (!log || !Array.isArray(log.records)) return ['log has no records'];
    if (!/^c_[0-9a-f]{32}$/.test(log.contributor || '')) errs.push('contributor id missing or malformed');
    log.records.forEach((r, i) => validateRecord(r, 'records[' + i + ']', errs, true));
    validateCounts(log.counts || {}, errs);
    return errs;
  }

  /** Validates a file someone hands to the pack builder. Returns a list of problems (empty = ok). */
  function validateExport(x) {
    const errs = [];
    if (!keysExactly(x, ['kind', 'v', 'contributor', 'exportedWeek', 'records', 'counts'], 'export', errs)) return errs;
    if (x.kind !== KIND || x.v !== VERSION) errs.push('not a ' + KIND + ' v' + VERSION + ' file');
    if (!/^c_[0-9a-f]{32}$/.test(x.contributor || '')) errs.push('contributor id missing or malformed');
    if (weekIndex(x.exportedWeek) < 0) errs.push('exportedWeek is not an ISO week');
    if (!Array.isArray(x.records)) errs.push('records is not a list');
    else x.records.forEach((r, i) => validateRecord(r, 'records[' + i + ']', errs, false));
    validateCounts(x.counts || {}, errs);
    return errs;
  }

  const api = {
    KIND, VERSION, BUCKETS, ACTIONS, WF_ACTION, RESPONSES, OUTCOMES,
    gapBucket, isoWeek, shapeOf, shapeKey, outcomeOf, defaultLog, addRun, markUndone, count,
    newContributorId, buildExport, validateLog, validateExport, emptyCounts
  };
  root.ButlerTeamLog = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
