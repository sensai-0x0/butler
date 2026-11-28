/* Butler content script: observe-only. Detects finished answers, ranks on the device and shows one chip. */
(function () {
  'use strict';
  if (window.__butlerLoaded) return;
  window.__butlerLoaded = true;

  const C = globalThis.ButlerCore;
  const X = globalThis.ButlerExtract;
  const A = globalThis.ButlerAdapters;
  const site = A.forHost(location.hostname);
  if (!site) return;

  // ---------- snapshot of profile and settings (read-only here) ----------
  let snap = null;
  function send(type, data) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(Object.assign({ type, site: site.id }, data || {}), (res) => {
          if (chrome.runtime.lastError) return resolve({ ok: false, error: chrome.runtime.lastError.message });
          resolve(res || { ok: false });
        });
      } catch (e) { resolve({ ok: false, error: String(e) }); } // extension reloaded
    });
  }
  async function refresh() { const r = await send('snapshot'); if (r.ok) snap = r.data; }
  refresh();
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.profile || ch.settings)) refresh(); });

  function enabledHere() {
    if (!snap) return false;
    const s = snap.settings;
    if (s.snoozeUntil && s.snoozeUntil > Date.now()) return false;
    if ((s.offSites || []).includes(site.id)) return false;
    return true;
  }

  // ---------- answer detection ----------
  const seenLen = new WeakMap(); // answer element -> text length when last finished
  const answered = new WeakSet(); // answers the user already responded to
  const habitLogged = new WeakSet();
  let wasStreaming = false;
  let finishTimer = null;
  const finishedAt = new WeakMap();

  const lengths = new WeakMap(); // answer element -> number of distinct lengths seen (growth)
  const streamed = new WeakSet();
  const inner = (el) => (site.id === 'claude' ? (el.querySelector('.font-claude-response, .font-claude-message, [class*="claude-response"]') || el) : el);

  function initExisting() {
    document.querySelectorAll(site.answerSel).forEach((el) => {
      const a = inner(el);
      seenLen.set(a, (a.innerText || '').length);
      answered.add(a);
    });
  }

  function check() {
    const el = site.lastAnswer();
    const streaming = site.isStreaming();
    if (!el) { wasStreaming = streaming; return; }
    const len = (el.innerText || '').length;
    const g = lengths.get(el) || { n: 0, last: -1 };
    if (g.last !== len) { g.n += 1; g.last = len; lengths.set(el, g); }
    if (streaming) { wasStreaming = true; streamed.add(el); clearTimeout(finishTimer); return; }
    // Finished = streaming stopped, or the answer grew in front of us (fallback when the
    // streaming indicator is missing). Old answers loaded in one go never count.
    if (!(wasStreaming || streamed.has(el) || g.n >= 2)) return;
    if (seenLen.get(el) === len) return;
    wasStreaming = false;
    clearTimeout(finishTimer);
    // Stability window: the answer must stop changing before it counts as finished.
    finishTimer = setTimeout(() => {
      const now = (el.innerText || '').length;
      if (site.isStreaming() || now !== len || now < 20) return;
      if (seenLen.get(el) === now) return;
      seenLen.set(el, now);
      onFinish(el);
    }, 600);
  }

  let pending = false;
  const mo = new MutationObserver(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; check(); });
  });

  function start() {
    initExisting();
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-is-streaming', 'data-testid'] });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  function onFinish(el) {
    finishedAt.set(el, performance.now());
    answered.delete(el);
    if (!enabledHere()) return;
    const pol = C.triggerPolicy(snap.profile);
    if (pol.mode === 'finish') setTimeout(() => offer(el, 'finish', null), pol.delayMs);
  }

  function answerOf(node) {
    const n = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!n) return null;
    const host = n.closest(site.answerSel);
    if (!host) return null;
    return inner(host);
  }

  function onCopyOrSelect(kind) {
    const sel = document.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (text.length < 20) return;
    const el = answerOf(sel.anchorNode);
    if (!el) return;
    if (!habitLogged.has(el)) {
      habitLogged.add(el);
      send('habit', { copiedFirst: true });
    }
    if (!enabledHere() || answered.has(el)) return;
    if (state !== 'hidden' && state !== 'receipt') return;
    const r = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
    offer(el, kind, { text, rect: r });
  }
  // Only real user gestures count: a page can dispatch synthetic copy and mouse events.
  document.addEventListener('copy', (e) => { if (e.isTrusted) setTimeout(() => onCopyOrSelect('copy'), 0); }, true);
  document.addEventListener('mouseup', (e) => { if (e.isTrusted) setTimeout(() => onCopyOrSelect('select'), 30); }, true);

  // ---------- suggestion state ----------
  let state = 'hidden'; // hidden | chip | preview | menu | running | receipt
  let cur = null;
  let ignoreTimer = null;
  let receiptTimer = null;
  let lastRun = null;
  const lastShown = {};

  function offer(el, trigger, selection) {
    if (!enabledHere() || answered.has(el)) return;
    if (state === 'chip' || state === 'preview' || state === 'menu' || state === 'running') return;
    const t0 = performance.now();
    const input = selection
      ? { text: selection.text, markdown: selection.text, headings: [], hasCode: /```|\n {4}\S/.test(selection.text) }
      : A.read(el);
    const features = X.features(input);
    const res = C.rank(snap.profile, features, snap.availability);
    if (!res.show) return;
    const top = res.ranked[0].id;
    if (!snap.settings.ignoreSpacing && !C.spacingAllows(snap.profile, top, lastShown[top])) return;
    const ctx = Object.assign({}, input, { url: location.href.split('#')[0], site: site.id, chatTitle: site.chatTitle(), settings: snap.settings, profile: snap.profile });
    cur = {
      el, trigger, input, features, ctx, ranked: res.ranked, steps: [top], menuIdx: 0,
      shownAt: performance.now(), finishedAt: finishedAt.get(el), rect: selection && selection.rect, slots: {}
    };
    lastShown[top] = Date.now();
    setState('chip');
    send('shown', { wf: top, features: { intent: features.intent, lenBucket: features.lenBucket } });
    cur.latencyMs = Math.round(performance.now() - t0);
  }

  function slotsFor(wf) {
    if (!cur.slots[wf]) cur.slots[wf] = X.slots(wf, cur.ctx);
    return cur.slots[wf];
  }

  function respond(response, input) {
    if (!cur) return;
    answered.add(cur.el);
    const featuresOut = { intent: cur.features.intent, lenBucket: cur.features.lenBucket };
    const now = performance.now();
    const extra = response === 'accept' ? {
      shownToAccept: now - cur.shownAt,
      finishToTrigger: cur.finishedAt != null ? cur.shownAt - cur.finishedAt : null,
      copiedFirst: cur.trigger === 'finish' ? false : null // copy-first was already logged by the copy handler
    } : {};
    if (response === 'accept') habitLogged.add(cur.el);
    for (const wf of response === 'accept' ? cur.steps : [cur.steps[0]]) {
      const slotChoice = response === 'accept' && wf === 'W1' && cur.slots.W1 && cur.slots.W1.teamId ? { linearTeamId: cur.slots.W1.teamId }
        : response === 'accept' && wf === 'W2' && cur.slots.W2 && cur.slots.W2.repo && !snap.settings.dryRun ? { githubRepo: cur.slots.W2.repo } : null;
      send('response', Object.assign({ wf, response, input, features: featuresOut, slotChoice }, extra));
    }
  }

  // ---------- keyboard ----------
  function inCode() {
    const a = document.activeElement;
    return !!(a && a.closest && a.closest('pre, code, .cm-editor, .monaco-editor'));
  }
  function hint(key) { send('hint', { key }); }

  window.addEventListener('keydown', (e) => {
    // The closed Shadow DOM is not a security boundary: the page can synthesise key events.
    // Never run, chain, undo or dismiss on a keyboard event the page dispatched.
    if (!e.isTrusted) return;
    if (state === 'hidden' || inCode()) {
      if (e.altKey && e.code === 'KeyZ' && !inCode() && lastRun && Date.now() - lastRun.ts < C.UNDO_WINDOW) { eat(e); doUndo(); }
      return;
    }
    const k = e.key;
    const alt = e.altKey && !e.ctrlKey && !e.metaKey;
    const digit = /^Digit[1-3]$/.test(e.code) ? +e.code.slice(5) : 0;

    if (alt && e.code === 'KeyZ') { eat(e); if (lastRun && Date.now() - lastRun.ts < C.UNDO_WINDOW) doUndo(); return; }

    if (state === 'receipt') { if (k === 'Escape') { eat(e); hide(); } return; }
    if (state === 'running') { if (k === 'Tab' || k === 'Escape') eat(e); return; }

    if (state === 'menu') {
      const opts = menuOptions();
      if (k === 'Escape') { eat(e); setState('preview'); return; }
      if (k === 'ArrowDown' || k === 'ArrowUp') { eat(e); cur.menuIdx = (cur.menuIdx + (k === 'ArrowDown' ? 1 : opts.length - 1)) % Math.max(1, opts.length); render(); return; }
      const pick = digit || (/^[1-3]$/.test(k) ? +k : 0);
      if (k === 'Enter' || pick) { eat(e); const o = opts[pick ? pick - 1 : cur.menuIdx]; if (o) { cur.steps.push(o.id); hint('shiftTab'); } setState('preview'); return; }
      if (k === 'Tab') { eat(e); setState('preview'); return; }
      return;
    }

    // chip or preview
    if (k === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      eat(e); hint('tab');
      if (state === 'chip') setState('preview'); else runNow('key');
      return;
    }
    if (k === 'Tab' && e.shiftKey) { eat(e); if (menuOptions().length) { cur.menuIdx = 0; setState('menu'); } return; }
    if (k === 'Escape') {
      eat(e); hint('esc');
      if (state === 'preview' && cur.steps.length > 1) { cur.steps.pop(); render(); return; }
      respond('dismiss', 'key'); hide(); return;
    }
    if (alt && digit) { eat(e); hint('alt'); pickAlternative(digit - 1); return; }
    if (alt && (k === 'ArrowDown' || e.code === 'ArrowDown')) { eat(e); hint('alt'); const i = cur.ranked.findIndex((r) => r.id === cur.steps[0]); pickAlternative((i + 1) % cur.ranked.length); return; }
    if (alt && e.code === 'Slash') { eat(e); cur.showHelp = !cur.showHelp; render(); return; }
    // The user types past the chip: weak ignore.
    if (state === 'chip' && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { respond('ignore', 'key'); hide(); }
  }, true);

  function eat(e) { e.preventDefault(); e.stopImmediatePropagation(); }

  function pickAlternative(i) {
    const c = cur.ranked[i];
    if (!c) return;
    cur.steps = [c.id].concat(cur.steps.slice(1).filter((s) => s !== c.id));
    render();
  }

  function menuOptions() {
    if (!cur) return [];
    return cur.ranked.filter((r) => !cur.steps.includes(r.id)).slice(0, 3);
  }

  // ---------- run and undo ----------
  async function runNow(input) {
    if (!cur || state === 'running') return;
    const steps = cur.steps.map((wf) => ({ wf, slots: slotsFor(wf) }));
    // Docs fallback: copy Markdown inside this user gesture, before the worker opens docs.new.
    const w3 = steps.find((s) => s.wf === 'W3');
    if (w3 && (w3.slots.mode === 'fallback' || !snap.settings.googleClientId)) {
      try { await navigator.clipboard.writeText(w3.slots.body); } catch (e) { /* clipboard denied: worker still opens docs.new */ }
    }
    respond('accept', input);
    cur.status = {};
    steps.forEach((s, i) => { cur.status['s' + i] = { status: 'queued' }; });
    setState('running');
    // Gap from answer finish (or chip shown) to run. The worker turns it into a coarse
    // bucket for the opt-in team log; the exact value is never stored there.
    const gapMs = Math.round(performance.now() - (cur.finishedAt != null ? cur.finishedAt : cur.shownAt));
    const r = await send('run', { steps, trigger: cur.trigger, gapMs });
    if (!cur) return;
    if (!r.ok) { cur.runError = r.error || 'run failed'; setState('receipt'); return; }
    lastRun = { runId: r.data.runId, ts: Date.now() };
    r.data.results.forEach((x) => { cur.status[x.id] = x; });
    setState('receipt');
  }

  chrome.runtime.onMessage.addListener((m) => {
    if (m.type === 'runUpdate' && cur && state === 'running') { cur.status[m.id] = m.r; render(); }
  });

  async function doUndo() {
    const r = await send('undo', { runId: lastRun && lastRun.runId });
    lastRun = null;
    cur = cur || {};
    cur.undoLines = r.ok ? r.data.lines : [r.error || 'Undo failed'];
    setState('receipt');
  }

  // ---------- rendering (Shadow DOM, no host-page layout) ----------
  let host = null, rootEl = null;
  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = 'butler-chip-host';
    host.style.cssText = 'position:fixed;z-index:2147483647;top:0;left:0;width:0;height:0;';
    const sh = host.attachShadow({ mode: 'closed' });
    sh.innerHTML = '<style>' + CSS + '</style><div class="b" role="dialog" aria-live="polite"></div>';
    rootEl = sh.querySelector('.b');
    rootEl.addEventListener('click', onClick);
    document.documentElement.appendChild(host);
  }

  function isDark() {
    const bg = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g);
    if (!bg || (bg.length === 4 && +bg[3] === 0)) return matchMedia('(prefers-color-scheme: dark)').matches || document.documentElement.classList.contains('dark');
    const [r, g, b] = bg.map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
  }

  function setState(s) {
    state = s;
    clearTimeout(ignoreTimer); clearTimeout(receiptTimer);
    if (s === 'chip') ignoreTimer = setTimeout(() => { if (state === 'chip') { respond('ignore', 'timeout'); hide(); } }, 8000);
    if (s === 'receipt') receiptTimer = setTimeout(hide, 8000);
    render();
  }

  function hide() { state = 'hidden'; if (rootEl) rootEl.innerHTML = ''; if (host) host.style.display = 'none'; if (cur) cur.undoLines = null; }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function hints(keys) {
    const h = snap.profile.hints || {};
    const label = { tab: state === 'chip' ? 'Tab preview' : 'Tab run', esc: 'Esc skip', shiftTab: '⇧Tab add step', alt: '⌥1–3 options' };
    const show = keys.filter((k) => (h[k] || 0) < 5 || (cur && cur.showHelp));
    return show.length ? '<div class="hints">' + show.map((k) => '<span>' + label[k] + '</span>').join('') + '<span class="q" data-a="help">?</span></div>' : '<div class="hints"><span class="q" data-a="help">?</span></div>';
  }

  function render() {
    if (state === 'hidden') return;
    ensureHost();
    host.style.display = 'block';
    rootEl.className = 'b ' + (isDark() ? 'dark' : 'light') + ' ' + state;
    let html = '';
    if (state === 'chip') {
      const wf = cur.steps[0];
      const coach = !snap.profile.coachSeen ? '<div class="coach">Tab to see it, Tab again to run, Esc to skip</div>' : '';
      if (coach && !cur.coachSent) { cur.coachSent = true; send('hint', { key: 'coach', coach: true }); }
      html = coach + '<div class="row"><span class="dot"></span><button class="main" data-a="preview">' + esc(X.describe(wf, slotsFor(wf))) + '</button><kbd>Tab</kbd><button class="x" data-a="skip" title="Skip (Esc)">×</button></div>' + alts() + hints(['tab', 'esc']);
    } else if (state === 'preview' || state === 'menu') {
      const cand = cur.ranked.find((r) => r.id === cur.steps[0]);
      html = '<div class="head">' + (cur.steps.length > 1 ? 'Run ' + cur.steps.length + ' steps' : 'Preview') + (snap.settings.dryRun ? ' <span class="tag">dry run</span>' : '') + '</div>';
      html += cur.steps.map((wf, i) => step(wf, i)).join('');
      if (cur.steps.length > 1) html += '<div class="note">Alongside: all steps read this answer only, so they run in parallel.</div>';
      html += '<div class="why">Why this? ' + esc(C.explain(cand)) + '</div>';
      if (state === 'menu') {
        html += '<div class="menu"><div class="head">Add a step</div>' + menuOptions().map((o, i) => '<div class="opt' + (i === cur.menuIdx ? ' sel' : '') + '" data-a="add" data-wf="' + o.id + '"><kbd>' + (i + 1) + '</kbd> ' + esc(C.WORKFLOWS[o.id].name) + '</div>').join('') + '</div>';
      }
      html += '<div class="row end"><button data-a="skip">Skip</button><button class="primary" data-a="run">Run <kbd>Tab</kbd></button></div>' + alts() + hints(['tab', 'esc', 'shiftTab', 'alt']);
    } else if (state === 'running' || state === 'receipt') {
      if (cur.undoLines) {
        html = '<div class="head">Undo</div>' + cur.undoLines.map((l) => '<div class="st">' + esc(l) + '</div>').join('');
      } else if (cur.runError) {
        html = '<div class="head">Butler</div><div class="st err">' + esc(cur.runError) + '</div>';
      } else {
        html = '<div class="head">' + (state === 'running' ? 'Running…' : 'Done') + (snap.settings.dryRun ? ' <span class="tag">dry run</span>' : '') + '</div>';
        html += (cur.steps || []).map((wf, i) => {
          const s = (cur.status || {})['s' + i] || {};
          const icon = s.status === 'ok' ? '✓' : s.status === 'error' ? '✗' : s.status === 'skipped' ? '–' : '…';
          const text = s.status === 'ok' ? s.label : s.status === 'error' ? s.error : s.status === 'skipped' ? 'Skipped' : C.WORKFLOWS[wf].name;
          const link = s.url ? ' <a href="' + esc(s.url) + '" target="_blank" rel="noopener">Open</a>' : '';
          return '<div class="st ' + (s.status || '') + '">' + icon + ' ' + esc(text) + link + '</div>';
        }).join('');
        if (state === 'receipt') html += '<div class="hints"><span>⌥Z undo (5 min)</span><span>Esc close</span></div>';
      }
    }
    rootEl.innerHTML = html;
    position();
  }

  function alts() {
    if (state !== 'chip' && state !== 'preview') return '';
    const others = cur.ranked.map((r, i) => ({ r, i })).filter((x) => x.r.id !== cur.steps[0]);
    if (!others.length || !(cur.showHelp || state === 'preview')) return '';
    return '<div class="alts">' + others.map((x) => '<span data-a="alt" data-i="' + x.i + '"><kbd>⌥' + (x.i + 1) + '</kbd> ' + esc(C.WORKFLOWS[x.r.id].name) + '</span>').join('') + '</div>';
  }

  function step(wf, i) {
    const sl = slotsFor(wf);
    let detail = '';
    if (wf === 'W1') detail = 'Team ' + esc(sl.teamLabel);
    if (wf === 'W2') detail = 'Repo ' + esc(sl.repo || 'not set');
    if (wf === 'W3') detail = esc(sl.docLabel) + (sl.todos.length ? ' · ' + sl.todos.length + ' TODO line(s) found' : '');
    const body = X.truncate(sl.body.replace(/\s+/g, ' '), 160);
    return '<div class="step"><div class="t">' + (i + 1) + '. ' + esc(X.describe(wf, sl)) + '</div><div class="f"><b>' + esc(sl.title) + '</b></div><div class="f dim">' + detail + '</div><div class="f dim body">' + esc(body) + '</div></div>';
  }

  function position() {
    const w = 360;
    let rect = cur && cur.rect;
    if (!rect && cur && cur.el && cur.el.isConnected) rect = cur.el.getBoundingClientRect();
    let top, left;
    const hgt = rootEl.offsetHeight || 80;
    if (rect && rect.bottom > 0 && rect.top < innerHeight) {
      top = Math.min(rect.bottom + 8, innerHeight - hgt - 16);
      left = Math.min(Math.max(16, rect.left), innerWidth - w - 16);
    } else { top = innerHeight - hgt - 96; left = innerWidth - w - 24; }
    rootEl.style.top = Math.max(8, top) + 'px';
    rootEl.style.left = Math.max(8, left) + 'px';
  }

  function onClick(e) {
    if (!e.isTrusted) return;
    const t = e.target.closest('[data-a]');
    if (!t) return;
    const a = t.getAttribute('data-a');
    if (a === 'preview') setState('preview');
    else if (a === 'skip') { respond('dismiss', 'click'); hide(); }
    else if (a === 'run') runNow('click');
    else if (a === 'add') { cur.steps.push(t.getAttribute('data-wf')); setState('preview'); }
    else if (a === 'alt') pickAlternative(+t.getAttribute('data-i'));
    else if (a === 'help') { cur.showHelp = !cur.showHelp; render(); }
  }

  const CSS = `
  .b{position:fixed;width:360px;box-sizing:border-box;font:13px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;border-radius:10px;padding:8px 10px;box-shadow:0 6px 24px rgba(0,0,0,.18);transition:opacity .15s}
  .b:empty{display:none}
  .light{background:#fff;color:#1c1c1e;border:1px solid #d8d8de}
  .dark{background:#232326;color:#ececf1;border:1px solid #3a3a40}
  button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:2px 6px;border-radius:6px}
  .light button:hover{background:#f0f0f4}.dark button:hover{background:#34343a}
  .row{display:flex;align-items:center;gap:6px}.row.end{justify-content:flex-end;margin-top:6px}
  .main{flex:1;text-align:left;font-weight:600;padding:2px 0}
  .dot{width:8px;height:8px;border-radius:50%;background:#6b5bff;flex:none}
  kbd{font:11px ui-monospace,monospace;border:1px solid currentColor;opacity:.7;border-radius:4px;padding:0 4px}
  .x{opacity:.6;font-size:16px;line-height:1}
  .primary{background:#6b5bff!important;color:#fff;padding:4px 10px}
  .head{font-weight:600;margin-bottom:4px}
  .tag{font-size:11px;font-weight:500;padding:1px 6px;border-radius:9px;background:#f5c84c;color:#3a2a00}
  .step{padding:6px 0;border-top:1px solid rgba(127,127,127,.25)}
  .t{font-weight:600}.f{margin-top:2px}.dim{opacity:.72}.body{font-size:12px}
  .why,.note{font-size:12px;opacity:.75;margin-top:6px}
  .hints{display:flex;gap:10px;flex-wrap:wrap;font-size:11px;opacity:.6;margin-top:6px}
  .q{cursor:pointer;margin-left:auto}
  .alts{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;margin-top:6px;opacity:.85}.alts span{cursor:pointer}
  .coach{font-size:12px;margin-bottom:6px;padding:4px 6px;border-radius:6px;background:rgba(107,91,255,.14)}
  .menu{margin-top:6px;border-top:1px solid rgba(127,127,127,.25);padding-top:6px}
  .opt{padding:3px 4px;border-radius:6px;cursor:pointer}.opt.sel{background:rgba(107,91,255,.18)}
  .st{padding:2px 0}.st.error,.st.err{color:#e5484d}.st.ok{color:inherit}
  a{color:#6b5bff}`;

  window.addEventListener('resize', () => { if (state !== 'hidden') position(); });
  window.addEventListener('scroll', () => { if (state !== 'hidden') position(); }, true);

  /* @dev-only:start */
  // Test hook: lets the headless test see state without reaching into the closed shadow root.
  // It exposes chip text to the page, so it is stripped from release builds by
  // scripts/build-release.js, and even in source it only arms in an unpacked (dev) install:
  // store installs always carry update_url in their manifest.
  if (!('update_url' in chrome.runtime.getManifest())) {
    document.documentElement.addEventListener('butler:probe', () => {
      document.documentElement.setAttribute('data-butler-state', state);
      document.documentElement.setAttribute('data-butler-text', rootEl ? rootEl.innerText.slice(0, 2000) : '');
      document.documentElement.setAttribute('data-butler-latency', cur && cur.latencyMs != null ? String(cur.latencyMs) : '');
    });
  }
  /* @dev-only:end */
})();
