# Pack review: butler.core 2026.12.0

> Example only: built by `demos/dogfood/run-demo.js` from synthetic exports, not real dogfood.

Draft built from 2 contributor export(s). Unsigned. Content hash `0defe944d8e9f8d1988e90af4de84aa06d7d1aeb890eb8216037fbb33ff0a996`.

## Core workflows (single-step runs)

| Workflow | Runs | Contributors | Undo | Fail | Trigger | Gap |
| --- | --- | --- | --- | --- | --- | --- |
| W1 Answer to Linear issue | 12 | 1 | 0% | 0% | finish | <10s |
| W2 Answer to GitHub issue | 14 | 1 | 7% | 0% | finish | <10s |
| W3 Chat to Google Doc | 6 | 1 | 0% | 0% | finish | 1-10m |

## Accept priors (capped at 20 pseudo-counts)

| Workflow | Shown | Accept | Dismiss | Ignore | Undo | Beta(α, β) |
| --- | --- | --- | --- | --- | --- | --- |
| W1 Answer to Linear issue | 27 | 23 | 4 | 0 | 0 | 18.037, 3.963 |
| W2 Answer to GitHub issue | 25 | 22 | 3 | 0 | 2 | 17.296, 4.704 |
| W3 Chat to Google Doc | 15 | 13 | 2 | 0 | 1 | 14, 4 |

## Checklist before signing (both signers)

- [ ] Every export was produced by the extension and handed over by its owner; none was edited by hand.
- [ ] `node packages/packs/build-pack.js` rebuilt the same `contentSha256` from the same exports on the second signer's machine.
- [ ] No template uses an action, site or permission the installed client lacks (the verifier checks this; confirm it passed).
- [ ] Accept priors look plausible: no workflow above 0.8 or below 0.2 mean without a reason.
- [ ] `expires` (2027-01-14T09:00:00Z) and `minClient` (0.1.0) are right.
- [ ] Signed with two of the three offline keys (`node packages/packs/sign.js`), and `verify` passes with the pinned public keys.
