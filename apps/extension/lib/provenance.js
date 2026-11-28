/* Butler value provenance: learns which step's output feeds a later step's input.
 *
 * When an action produces a value (an issue URL or key, a doc id), Butler keeps a keyed
 * hash of it for a short time. When a later step's input contains a value with the same
 * hash, that is a data edge from the producer to the consumer. Over runs this gives a
 * real dependency graph: steps whose inputs never contain an earlier step's output are
 * independent and may run in parallel; anything else runs in order (ADR 0010).
 *
 * Privacy: values are normalised and hashed in memory with a per-device salt. The table
 * holds only hashes, a typed node key ('linear.issue.create') and a time, lives in
 * session storage and expires after 30 minutes. The learned statistics are counts keyed
 * by typed node pairs only. Nothing here is exported or sent anywhere.
 *
 * Pure logic: no DOM and no chrome.* calls, so it runs in Node tests. */
(function (root) {
  'use strict';

  const TTL_MS = 30 * 60 * 1000;
  const MAX_ENTRIES = 200;
  const MAX_TOKENS = 50;
  const NODES = ['linear.issue.create', 'github.issue.create', 'gdocs.doc.append'];
  const DEFAULTS = { minRuns: 5, minLinkShare: 0.3, earlyLinks: 2 };

  // ---------- normalised tokens: ids and links, never free text ----------
  const URL_RE = /\bhttps?:\/\/[^\s<>"'`)\]]+/gi;
  const LINEAR_KEY_RE = /\b[A-Z][A-Z0-9]{1,9}-\d{1,7}\b/g;
  const GH_REF_RE = /\b([A-Za-z0-9_.-]{1,39}\/[A-Za-z0-9_.-]{1,100})#(\d{1,7})\b/g;

  function normUrl(u) {
    try {
      const x = new URL(u.replace(/[.,;:!?]+$/, ''));
      const host = x.hostname.toLowerCase().replace(/^www\./, '');
      const m = /^\/document\/d\/([A-Za-z0-9_-]{10,})/.exec(x.pathname);
      if (host === 'docs.google.com' && m) return 'gdoc:' + m[1];
      const gh = /^\/([^/]+)\/([^/]+)\/(issues|pull)\/(\d+)/.exec(x.pathname);
      if (host === 'github.com' && gh) return 'gh:' + (gh[1] + '/' + gh[2]).toLowerCase() + '#' + gh[4];
      const lin = /^\/[^/]+\/issue\/([A-Za-z][A-Za-z0-9]{1,9}-\d{1,7})/.exec(x.pathname);
      if (host === 'linear.app' && lin) return 'lin:' + lin[1].toUpperCase();
      return 'url:' + host + x.pathname.replace(/\/+$/, '');
    } catch (e) { return null; }
  }

  /** Identifiers in a piece of text, normalised so the same value matches however it was written. */
  function tokensOf(text) {
    const out = new Set();
    const s = String(text || '');
    for (const u of s.match(URL_RE) || []) { const t = normUrl(u); if (t) out.add(t); }
    for (const m of s.matchAll(GH_REF_RE)) out.add('gh:' + m[1].toLowerCase() + '#' + m[2]);
    for (const k of s.match(LINEAR_KEY_RE) || []) out.add('lin:' + k);
    return Array.from(out).slice(0, MAX_TOKENS);
  }

  /** Tokens from an action's result ({ url, label, handle }). */
  function outputsOf(value) {
    if (!value) return [];
    return tokensOf([value.url, value.label].filter(Boolean).join(' '));
  }

  // ---------- keyed hash (device salt; never leaves the device) ----------
  // FNV-1a 64. Not a cryptographic MAC: the hashes never leave the device and expire in
  // 30 minutes, so this only keeps raw ids out of storage at rest.
  function keyedHash(salt, token) {
    let h = 0xcbf29ce484222325n;
    const s = String(salt) + '\u0000' + token;
    for (let i = 0; i < s.length; i++) { h ^= BigInt(s.charCodeAt(i)); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; }
    return h.toString(16).padStart(16, '0');
  }

  function emptyTable() { return { v: 1, entries: [] }; }
  function live(table, now) { return (table && table.entries || []).filter((e) => now - e.ts < TTL_MS); }

  /** Remember the outputs of one action. node: 'linear.issue.create'. */
  function record(table, node, tokens, salt, now) {
    if (!NODES.includes(node) || !tokens.length) return { v: 1, entries: live(table, now) };
    const add = tokens.map((t) => ({ h: keyedHash(salt, t), node, ts: now }));
    return { v: 1, entries: live(table, now).concat(add).slice(-MAX_ENTRIES) };
  }

  /**
   * A step is about to consume `texts`. Returns, for every producer node still in the
   * window, whether this consumer's input contains one of its outputs.
   * [{ producer: 'linear.issue.create', linked: true }, ...]. A node never feeds itself.
   */
  function consume(table, node, texts, salt, now) {
    const entries = live(table, now);
    const hs = new Set(tokensOf((texts || []).join('\n')).map((t) => keyedHash(salt, t)));
    const producers = new Map();
    for (const e of entries) {
      if (e.node === node) continue;
      producers.set(e.node, producers.get(e.node) || hs.has(e.h));
    }
    return Array.from(producers, ([producer, linked]) => ({ producer, linked }));
  }

  /** Fold one consume() result into the counts. stats: { 'a>b': { seen, linked } }. */
  function observe(stats, consumer, matches) {
    const out = Object.assign({}, stats || {});
    for (const m of matches) {
      const k = m.producer + '>' + consumer;
      const c = Object.assign({ seen: 0, linked: 0 }, out[k]);
      c.seen += 1;
      if (m.linked) c.linked += 1;
      out[k] = c;
    }
    return out;
  }

  /**
   * Does b depend on a? 'depends' | 'independent' | 'unknown'.
   * Early evidence of a link counts at once; independence needs minRuns clean runs.
   */
  function dependency(stats, a, b, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const c = (stats || {})[a + '>' + b];
    if (!c) return 'unknown';
    if (c.linked >= o.earlyLinks) return 'depends';
    if (c.seen < o.minRuns) return 'unknown';
    if (c.linked === 0) return 'independent';
    return c.linked / c.seen >= o.minLinkShare ? 'depends' : 'independent';
  }

  /**
   * Dependencies for a learned workflow, for runGraph. steps: node keys in the order the
   * user ran them. A later step depends on an earlier one unless the evidence says they
   * are independent: when in doubt, run in order (the more reliable option).
   * Returns [{ id: 's0', node, deps: [] }, ...].
   */
  function planDeps(steps, stats, opts) {
    return steps.map((node, i) => ({
      id: 's' + i,
      node,
      deps: steps.slice(0, i).map((a, j) => (dependency(stats, a, node, opts) === 'independent' ? null : 's' + j)).filter(Boolean)
    }));
  }

  const api = { TTL_MS, MAX_ENTRIES, NODES, DEFAULTS, tokensOf, outputsOf, keyedHash, emptyTable, record, consume, observe, dependency, planDeps };
  root.ButlerProvenance = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
