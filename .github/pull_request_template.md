## Linear issue

BUT-

## What changed

<!-- One or two sentences. -->

## How it was tested

- [ ] `npm run lint` and `npm test`
- [ ] `npm run e2e` (if the extension changed)

## Privacy and security

- [ ] Nothing new is stored or exported outside the closed vocabulary in `apps/extension/lib/teamlog.js` and the event schema
- [ ] No answer text, titles, links, ids or exact times reach logs, storage meant for export, or `console.*`
- [ ] New user-input handlers check `event.isTrusted`
- [ ] Touches a CODEOWNERS privacy path: both founders review

## Decision

<!-- If this settles a design choice, add or link an ADR in docs/decisions/. -->
