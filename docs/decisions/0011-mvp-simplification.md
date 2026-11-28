# 0011. Cut what the MVP does not use

- Status: accepted
- Date: 2026-11-28
- Deciders: Sunyata
- Linear: BUT-1

## Context
A quality pass against the MVP scope (browser extension, on-device inference, W1–W3, keyboard controls, adaptive threshold, signed hand-written pack v0) found code with no consumer in the MVP. Every MVP chain reads only the chat answer, so all chained steps are independent by construction, and the extension does not load packs yet. Code with no consumer still costs review time, test time and a larger privacy surface.

## Decision
Removed, restorable from commit `fe3b53f` (the last commit before this change):

| Cut | Why | Restore when |
| --- | --- | --- |
| Value provenance (`apps/extension/lib/provenance.js`, its tests, the salt, the session table, the `profile.provenance` counts). ADR 0010 is now deferred. | Its only consumer is the pattern miner for learned workflows, which is not in the MVP. W1–W3 chains have no data edges, so it only collected counts nobody read. Removing it also takes a hashed-id table off the device. | Learned multi-step workflows (M3). `git checkout fe3b53f -- apps/extension/lib/provenance.js apps/extension/test/provenance.test.js` and re-wire `run()` in `background.js`. |
| Chain templates and the chain-transition prior in the pack builder, plus the run, undo and fail-rate bars that gated them. | Chains are composed by the user on the keyboard. Nothing in the client reads pack chains or `priors.transition`. | When the ranker suggests chains itself. |
| `cohort` (staged rollout) and `revokes` / `installed.revoked` (rollback list) in the manifest and verifier. | Pack v0 ships only to the founders. Staged rollout needs check-ins and aggregates that do not exist yet. Until then, a bad pack is fixed by signing a newer version, which the no-downgrade check already enforces. | Before the first pack goes to users outside the team (M3). |
| Committed synthetic exports under `demos/dogfood/exports/`. | Generated fixtures: about 1,600 lines of JSON, rebuilt on every demo run. The demo now keeps them in memory. | Never needed. `packages/packs/test/fixtures.js` remains the source. |

Kept: 2-of-3 Ed25519 signing, content hash, no-downgrade check, expiry, `minClient`, known-action check, the strict closed-vocabulary team export (needed for pack v0 timing and accept priors), the trust controller, the graph scheduler, and both security fixes from ADR 0009.

## Consequences
- ADR 0003 (staged rollout, rollback) and ADR 0010 (provenance) are partly deferred, not reversed. The spec text in `plans/03` still describes the full design and is the target for M3.
- Less to review per change, and a smaller set of on-device stores to delete.
- Risk: if a W1–W3 chain ever passes one step's output to another (for example, linking the new Linear issue in the GitHub issue), it must declare `deps` by hand. The scheduler still honours `deps`.
