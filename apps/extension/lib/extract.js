/* Butler extraction: rule-based features and preview slots. No generative model, a few ms.
 * Text is used in memory only; features hold no free text. */
(function (root) {
  'use strict';

  const RE = {
    bug: /\b(bug|crash(es|ed)?|fails?|failing|broken|regression|steps to reproduce|repro|expected behaviou?r|actual behaviou?r)\b/i,
    task: /\b(todo|to-do|action items?|next steps?|tasks?|implement|acceptance criteria|user story|should|must)\b/i,
    error: /\b(error|exception|traceback|stack trace|TypeError|ReferenceError|NullPointer|segfault|panic:|undefined is not)\b/,
    summary: /\b(summary|in summary|tl;?dr|key (points|takeaways)|overview|conclusion|recap)\b/i,
    todoLine: /^\s*(?:[-*]\s*)?(?:\[ \]|TODO:?)\s+(.+)$/gim
  };

  function lenBucket(n) {
    // log2 buckets of characters, 0..4
    if (n < 200) return 0;
    if (n < 800) return 1;
    if (n < 2000) return 2;
    if (n < 5000) return 3;
    return 4;
  }

  function todos(text) {
    const out = [];
    let m;
    RE.todoLine.lastIndex = 0;
    while ((m = RE.todoLine.exec(text)) && out.length < 5) out.push(m[1].trim().slice(0, 120));
    return out;
  }

  /** input: { text, hasCode, headings } -> features (no text). */
  function features(input) {
    const text = input.text || '';
    const f = {
      bug: RE.bug.test(text),
      task: RE.task.test(text),
      error: RE.error.test(text),
      summary: RE.summary.test(text),
      code: !!input.hasCode || /```/.test(text),
      headings: (input.headings || []).length,
      todos: todos(text).length,
      lenBucket: lenBucket(text.length)
    };
    f.intent = f.code && f.error ? 'code' : f.bug ? 'bug' : f.task ? 'task' : f.summary ? 'summary' : f.lenBucket >= 3 ? 'spec' : 'other';
    return f;
  }

  function firstSentence(text) {
    const line = (text || '').split('\n').map((s) => s.replace(/^[#>*\-\s\d.]+/, '').replace(/[`*_]/g, '').trim()).find((s) => s.length > 3) || 'Untitled';
    const m = line.match(/^(.{8,}?[.!?])(\s|$)/);
    return (m ? m[1] : line).replace(/[.:]$/, '');
  }

  function truncate(s, n) { s = (s || '').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; }

  /** Title: first heading if any, else the first sentence. */
  function title(input) {
    const h = (input.headings || []).find((x) => x && x.trim().length > 3);
    return truncate(h || firstSentence(input.markdown || input.text), 80);
  }

  /**
   * Build the slots for a workflow's preview and action.
   * ctx: { text, markdown, headings, url, site, chatTitle, settings: publicSettings, profile }
   */
  function slots(wfId, ctx) {
    const s = ctx.settings || {};
    const body = (ctx.markdown || ctx.text || '').trim();
    const link = ctx.url ? '\n\n---\nFrom ' + (ctx.site === 'claude' ? 'Claude' : 'ChatGPT') + ': ' + ctx.url : '';
    const t = title(ctx);
    if (wfId === 'W1') {
      const team = (s.linearTeams || []).find((x) => x.id === ((ctx.profile && ctx.profile.slots.linearTeamId) || s.linearTeamId)) || (s.linearTeams || [])[0] || null;
      return { title: t, body: body + link, teamId: team ? team.id : null, teamLabel: team ? team.key || team.name : (s.dryRun ? 'DEMO' : '?') };
    }
    if (wfId === 'W2') {
      const repo = (ctx.profile && ctx.profile.slots.githubRepo) || s.githubRepo || (s.dryRun ? 'you/demo-repo' : '');
      return { title: t, body: body + link, repo };
    }
    if (wfId === 'W3') {
      const heading = '## ' + t + '\n\n';
      return {
        title: ctx.chatTitle ? truncate(ctx.chatTitle, 80) : t,
        body: heading + body + link + '\n',
        mode: s.gdocsMode || 'fallback', // 'new' | 'append' | 'fallback'
        docLabel: s.gdocsMode === 'append' && s.gdocsDocName ? s.gdocsDocName : s.gdocsMode === 'new' || s.gdocsMode === 'append' ? 'a new Google Doc' : 'docs.new (Markdown copied)',
        todos: todos(body)
      };
    }
    throw new Error('unknown workflow ' + wfId);
  }

  function describe(wfId, sl) {
    if (wfId === 'W1') return 'Create Linear issue in ' + sl.teamLabel;
    if (wfId === 'W2') return 'Create GitHub issue in ' + (sl.repo ? sl.repo.split('/').pop() : '?');
    return sl.mode === 'append' ? 'Append to ' + sl.docLabel : sl.mode === 'new' ? 'Save to a new Google Doc' : 'Copy as Markdown and open docs.new';
  }

  const api = { features, slots, title, describe, todos, lenBucket, truncate };
  root.ButlerExtract = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
