# CLAUDE.md

Rules for Claude Code agents in this repo. Humans decide, merge, sign packs and talk to users; agents draft.

## Before you start
- Work only from a Linear issue labelled `agent-ok`. Branch `BUT-<n>-<slug>`; put the Linear id in the PR.
- Read the relevant plan in `plans/` and any ADR in `docs/decisions/` it touches. If your change contradicts an accepted ADR, stop and say so in the PR rather than working around it.

## Hard rules (privacy and safety)
- Never store, log or export answer text, titles, links, ids or exact times outside what the spec allows. The team export vocabulary in `apps/extension/lib/teamlog.js` is closed: extending it needs an ADR and both founders' review.
- Every new user-input handler in a content script checks `event.isTrusted`.
- Keep `@dev-only` fences around test hooks; `npm run build` must still pass.
- Never commit real team exports, `*.pem` keys, tokens or `.env` files. This repo is public.
- Never merge, sign a pack, change CODEOWNERS or CI permissions, or push to `main`.

## How to work
- Prefer the more reliable option; keep the 50 ms trigger-to-chip budget; run steps in parallel only when they have no data dependency.
- Pure logic stays free of DOM and `chrome.*` so it runs in Node tests (`lib/core.js`, `lib/teamlog.js`, `lib/provenance.js`, `packages/packs/pack.js`).
- Add or update tests with every change. Run `npm run lint && npm test`; run `npm run e2e` if the extension changed; run `npm run demo:dogfood` if packs or the team export changed.
- No new runtime dependencies without saying why in the PR. The extension has no build step on purpose.
- In the PR, state what you did not test (for example, the live chatgpt.com or claude.ai DOM).
