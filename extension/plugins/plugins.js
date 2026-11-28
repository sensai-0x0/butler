/* Butler plugins: the only code that talks to the network, and only to official APIs.
 * Loaded by the service worker. Each plugin: available(), act(slots, ctx), undo(handle, ctx). */
(function (root) {
  'use strict';

  async function json(res, what) {
    let body = null;
    try { body = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok) {
      const msg = body && (body.message || (body.errors && body.errors[0] && body.errors[0].message) || (body.error && (body.error.message || body.error)));
      throw new Error(what + ': ' + res.status + (msg ? ' ' + msg : ''));
    }
    return body;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fakeId = () => Math.floor(100 + Math.random() * 900);

  // ---------- Linear (GraphQL, personal API key) ----------
  async function linearGql(key, query, variables) {
    const res = await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: key },
      body: JSON.stringify({ query, variables })
    });
    const body = await json(res, 'Linear');
    if (body.errors && body.errors.length) throw new Error('Linear: ' + body.errors[0].message);
    return body.data;
  }

  const linear = {
    id: 'linear',
    available: (sec, set) => !!set.dryRun || !!sec.linearKey,
    async teams(key) {
      const d = await linearGql(key, 'query { teams(first: 50) { nodes { id key name } } }');
      return d.teams.nodes;
    },
    async act(sl, ctx) {
      if (ctx.dryRun) { await sleep(350); const n = fakeId(); return { label: 'DRY-' + n, url: null, handle: { dry: true, id: 'dry-' + n } }; }
      if (!sl.teamId) throw new Error('Linear: pick a default team in Butler options');
      const d = await linearGql(ctx.secrets.linearKey,
        'mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier url } } }',
        { input: { teamId: sl.teamId, title: sl.title, description: sl.body } });
      if (!d.issueCreate.success) throw new Error('Linear: issue was not created');
      const i = d.issueCreate.issue;
      return { label: i.identifier + ' created', url: i.url, handle: { id: i.id, identifier: i.identifier } };
    },
    async undo(h, ctx) {
      if (h.dry) { await sleep(150); return 'archived (dry run)'; }
      const d = await linearGql(ctx.secrets.linearKey, 'mutation($id: String!) { issueArchive(id: $id) { success } }', { id: h.id });
      if (!d.issueArchive.success) throw new Error('Linear: archive failed');
      return 'archived ' + h.identifier;
    }
  };

  // ---------- GitHub (REST, fine-grained PAT with Issues read/write) ----------
  function gh(token, path, method, body) {
    return fetch('https://api.github.com' + path, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json'
      },
      body: body ? JSON.stringify(body) : undefined
    });
  }

  const github = {
    id: 'github',
    available: (sec, set) => !!set.dryRun || (!!sec.githubToken && /^[\w.-]+\/[\w.-]+$/.test(set.githubRepo || '')),
    async act(sl, ctx) {
      if (ctx.dryRun) { await sleep(450); const n = fakeId(); return { label: '#' + n + ' created in ' + sl.repo, url: null, handle: { dry: true } }; }
      if (!/^[\w.-]+\/[\w.-]+$/.test(sl.repo || '')) throw new Error('GitHub: set a default repo as owner/name in options');
      const res = await gh(ctx.secrets.githubToken, '/repos/' + sl.repo + '/issues', 'POST', { title: sl.title, body: sl.body });
      const i = await json(res, 'GitHub');
      return { label: '#' + i.number + ' created in ' + sl.repo, url: i.html_url, handle: { repo: sl.repo, number: i.number } };
    },
    async undo(h, ctx) {
      if (h.dry) { await sleep(150); return 'closed (dry run)'; }
      const res = await gh(ctx.secrets.githubToken, '/repos/' + h.repo + '/issues/' + h.number, 'PATCH', { state: 'closed', state_reason: 'not_planned' });
      await json(res, 'GitHub');
      return 'closed #' + h.number + ' as not planned';
    }
  };

  // ---------- Google Docs (OAuth drive.file) with Markdown + docs.new fallback ----------
  async function googleToken(ctx, interactive) {
    const cached = ctx.google && ctx.google.token && ctx.google.expiresAt > Date.now() + 60000 ? ctx.google.token : null;
    if (cached) return cached;
    if (!ctx.settings.googleClientId) throw new Error('Google: add an OAuth client ID in options');
    const redirect = chrome.identity.getRedirectURL();
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: ctx.settings.googleClientId,
      response_type: 'token',
      redirect_uri: redirect,
      scope: 'https://www.googleapis.com/auth/drive.file',
      prompt: interactive ? 'consent' : ''
    });
    const resp = await chrome.identity.launchWebAuthFlow({ url, interactive: interactive !== false });
    const frag = new URLSearchParams(new URL(resp).hash.slice(1));
    const token = frag.get('access_token');
    if (!token) throw new Error('Google: sign-in returned no token');
    const g = { token, expiresAt: Date.now() + (Number(frag.get('expires_in')) || 3000) * 1000 };
    await chrome.storage.session.set({ google: g });
    return token;
  }

  async function createDoc(token, name, markdown) {
    const boundary = 'butler' + Math.random().toString(36).slice(2);
    const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify({ name, mimeType: 'application/vnd.google-apps.document' }) +
      '\r\n--' + boundary + '\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n' + markdown + '\r\n--' + boundary + '--';
    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/related; boundary=' + boundary }, body
    });
    return json(res, 'Google Drive');
  }

  const gdocs = {
    id: 'gdocs',
    available: () => true, // the fallback always works
    async act(sl, ctx) {
      if (ctx.dryRun) { await sleep(300); return { label: sl.mode === 'fallback' ? 'Markdown copied (dry run, docs.new not opened)' : 'Saved to Google Doc (dry run)', url: null, handle: { dry: true } }; }
      if (sl.mode === 'fallback' || !ctx.settings.googleClientId) {
        await chrome.tabs.create({ url: 'https://docs.new', active: true });
        return { label: 'Markdown copied, docs.new opened: paste with Ctrl/⌘+V', url: null, handle: { none: true } };
      }
      const token = await googleToken(ctx, true);
      if (sl.mode === 'append' && ctx.settings.gdocsDocId) {
        const id = ctx.settings.gdocsDocId;
        const doc = await json(await fetch('https://docs.googleapis.com/v1/documents/' + id + '?fields=body.content(endIndex)', { headers: { Authorization: 'Bearer ' + token } }), 'Google Docs');
        const content = doc.body.content;
        const index = Math.max(1, content[content.length - 1].endIndex - 1);
        const text = '\n' + sl.body;
        await json(await fetch('https://docs.googleapis.com/v1/documents/' + id + ':batchUpdate', {
          method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ requests: [{ insertText: { location: { index }, text } }] })
        }), 'Google Docs');
        return { label: 'Appended to ' + (ctx.settings.gdocsDocName || 'your doc'), url: 'https://docs.google.com/document/d/' + id + '/edit', handle: { docId: id, start: index, end: index + text.length } };
      }
      // 'append' with no log yet: create "Butler log" once and append to it from then on.
      const isLog = sl.mode === 'append';
      const f = await createDoc(token, isLog ? 'Butler log' : sl.title, sl.body);
      return {
        label: 'Created doc "' + f.name + '"',
        url: 'https://docs.google.com/document/d/' + f.id + '/edit',
        handle: { fileId: f.id, created: true, wasLog: isLog },
        saveDoc: isLog ? { id: f.id, name: f.name } : null
      };
    },
    async undo(h, ctx) {
      if (h.dry) { await sleep(150); return 'removed (dry run)'; }
      if (h.none) return 'nothing to undo for docs.new: close that tab';
      const token = await googleToken(ctx, true);
      if (h.created) {
        const res = await fetch('https://www.googleapis.com/drive/v3/files/' + h.fileId, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
        if (!res.ok && res.status !== 404) throw new Error('Google Drive: delete failed ' + res.status);
        return 'deleted the new doc';
      }
      await json(await fetch('https://docs.googleapis.com/v1/documents/' + h.docId + ':batchUpdate', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: [{ deleteContentRange: { range: { startIndex: h.start, endIndex: h.end } } }] })
      }), 'Google Docs');
      return 'removed the appended text';
    },
    googleToken,
    createDoc
  };

  const api = { linear, github, gdocs };
  root.ButlerPlugins = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
