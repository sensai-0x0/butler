# Pack review: butler.core 2026.12.0

> Example only: built from the synthetic fixtures in `tools/pack/test/fixtures/`, not real dogfood. Delete once the first real draft exists.

Draft built from 2 contributor export(s). Unsigned. Content hash `c29c1a38a15dcaa06eaf986caeeb2d674f15e9c87054c15cee92c3c66cfaa16b`.

## Shapes

| Shape | Runs | Contributors | Undo | Fail | Trigger | Gap | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| github.issue.create | 14 | 1 | 7% | 0% | finish | <10s | core template (timing) |
| linear.issue.create | 12 | 1 | 0% | 0% | finish | <10s | core template (timing) |
| gdocs.doc.append | 6 | 1 | 0% | 0% | finish | 1-10m | core template (timing) |
| github.issue.create + linear.issue.create | 6 | 1 | 0% | 0% | finish | <10s | ships as C1 ⚠ one contributor |
| gdocs.doc.append + linear.issue.create | 5 | 1 | 0% | 0% | copy | 10-60s | ships as C2 ⚠ one contributor |
| gdocs.doc.append + github.issue.create | 2 | 1 | 50% | 0% | select | 1-10m | held: fewer than 3 runs, undo rate 50% |

## Accept priors (capped at 20 pseudo-counts)

| Workflow | Shown | Accept | Dismiss | Ignore | Undo | Beta(α, β) |
| --- | --- | --- | --- | --- | --- | --- |
| W1 Answer to Linear issue | 27 | 23 | 4 | 0 | 0 | 18.037, 3.963 |
| W2 Answer to GitHub issue | 25 | 22 | 3 | 0 | 2 | 17.296, 4.704 |
| W3 Chat to Google Doc | 15 | 13 | 2 | 0 | 1 | 14, 4 |

## Checklist before signing (both signers)

- [ ] Every export was produced by the extension and handed over by its owner; none was edited by hand.
- [ ] `node tools/pack/build-pack.js` rebuilt the same `contentSha256` from the same exports on the second signer's machine.
- [ ] No template uses an action, site or permission the installed client lacks (the verifier checks this; confirm it passed).
- [ ] Chains marked "one contributor" are habits you are both happy to suggest to every new user.
- [ ] Accept priors look plausible: no workflow above 0.8 or below 0.2 mean without a reason.
- [ ] `expires` (2027-01-12T13:05:11Z) and `minClient` (0.1.0) are right.
- [ ] `cohort` is stage 0 (internal dogfood). Change it only through the staged rollout (1/10/50/100%).
- [ ] `revokes` lists any bad earlier version.
- [ ] Signed with two of the three offline keys (`node tools/pack/sign.js`), and `verify` passes with the pinned public keys.
- [ ] Previous two good packs are kept for rollback.
