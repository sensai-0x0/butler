# 0009. Ignore synthetic input; strip the test hook from releases

- Status: accepted
- Date: 2026-11-28

## Context
`notes-for-mvp.md` section 4: the closed Shadow DOM is not a security boundary, and the `butler:probe` test hook lets the page read chip text.

## Decision
Every user-input handler in the content script (keydown, copy, mouseup, chip click) returns early unless `event.isTrusted`. The probe hook sits inside a `@dev-only` fence, only arms in unpacked installs (no `update_url`), and `npm run build` strips it and fails if anything dev-only survives. Tests cover both, including a headless check that page-dispatched Tab, Esc and Alt+Z do nothing.
