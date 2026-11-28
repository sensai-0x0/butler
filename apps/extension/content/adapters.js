/* Site adapters: read-only selectors for AI answers. Butler never types into or drives these sites.
 * Selectors are best guesses at the Nov 2026 DOM and are the most fragile part of the POC. */
(function (root) {
  'use strict';

  const any = (sel) => !!document.querySelector(sel);
  const last = (sel) => { const all = document.querySelectorAll(sel); return all.length ? all[all.length - 1] : null; };

  const ADAPTERS = {
    chatgpt: {
      id: 'chatgpt',
      match: /(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/,
      answerSel: '[data-message-author-role="assistant"]',
      lastAnswer() { return last(this.answerSel); },
      isStreaming() {
        return any('[data-testid="stop-button"], button[aria-label*="Stop" i][data-testid], .result-streaming');
      },
      chatTitle() { const a = document.querySelector('nav a[aria-current="page"], nav [data-active] a'); return (a && a.textContent.trim()) || document.title.replace(/\s*[|-]\s*ChatGPT.*$/, '') || null; }
    },
    claude: {
      id: 'claude',
      match: /(^|\.)claude\.ai$/,
      answerSel: '[data-is-streaming]',
      lastAnswer() {
        const el = last(this.answerSel);
        if (!el) return null;
        return el.querySelector('.font-claude-response, .font-claude-message, [class*="claude-response"]') || el;
      },
      isStreaming() { return any('[data-is-streaming="true"]'); },
      chatTitle() { const t = document.title.replace(/\s*[-|]\s*Claude\s*$/, '').trim(); return t && t !== 'Claude' ? t : null; }
    }
  };

  function forHost(host) {
    for (const k of Object.keys(ADAPTERS)) if (ADAPTERS[k].match.test(host)) return ADAPTERS[k];
    return null;
  }

  /** Lightweight DOM to Markdown for the preview and the action body. */
  function toMarkdown(el) {
    const out = [];
    function inline(n) {
      if (n.nodeType === 3) return n.nodeValue;
      if (n.nodeType !== 1) return '';
      const tag = n.tagName;
      if (tag === 'BUTTON' || tag === 'SVG' || n.getAttribute('aria-hidden') === 'true') return '';
      const inner = Array.from(n.childNodes).map(inline).join('');
      if (tag === 'CODE') return '`' + inner + '`';
      if (tag === 'STRONG' || tag === 'B') return '**' + inner + '**';
      if (tag === 'EM' || tag === 'I') return '*' + inner + '*';
      if (tag === 'A' && n.href) return '[' + inner + '](' + n.href + ')';
      if (tag === 'BR') return '\n';
      return inner;
    }
    function block(n, depth) {
      if (n.nodeType === 3) { const t = n.nodeValue.trim(); if (t) out.push(t); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === 'BUTTON' || n.getAttribute('aria-hidden') === 'true') return;
      if (/^H[1-6]$/.test(tag)) { out.push('#'.repeat(+tag[1]) + ' ' + n.textContent.trim()); return; }
      if (tag === 'P') { out.push(inline(n).trim()); return; }
      if (tag === 'PRE') {
        const code = n.querySelector('code');
        const lang = code && (code.className.match(/language-([\w+-]+)/) || [])[1];
        out.push('```' + (lang || '') + '\n' + (code || n).textContent.replace(/\n$/, '') + '\n```');
        return;
      }
      if (tag === 'UL' || tag === 'OL') {
        let i = 1;
        for (const li of n.children) {
          if (li.tagName !== 'LI') continue;
          const own = Array.from(li.childNodes).filter((c) => !(c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName)));
          out.push('  '.repeat(depth) + (tag === 'OL' ? i++ + '. ' : '- ') + own.map(inline).join('').trim());
          for (const c of li.children) if (/^(UL|OL)$/.test(c.tagName)) block(c, depth + 1);
        }
        return;
      }
      if (tag === 'BLOCKQUOTE') { out.push('> ' + n.textContent.trim()); return; }
      if (tag === 'TABLE') {
        const rows = Array.from(n.querySelectorAll('tr')).map((r) => '| ' + Array.from(r.children).map((c) => c.textContent.trim()).join(' | ') + ' |');
        if (rows.length) rows.splice(1, 0, rows[0].replace(/[^|]+/g, ' --- '));
        out.push(rows.join('\n'));
        return;
      }
      for (const c of n.childNodes) block(c, depth);
    }
    block(el, 0);
    return out.filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function read(el) {
    const headings = Array.from(el.querySelectorAll('h1,h2,h3')).map((h) => h.textContent.trim()).slice(0, 10);
    return { text: el.innerText || el.textContent || '', hasCode: !!el.querySelector('pre'), headings, markdown: toMarkdown(el) };
  }

  root.ButlerAdapters = { ADAPTERS, forHost, toMarkdown, read };
})(globalThis);
