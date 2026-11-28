# Notes for the Butler MVP

Nov 28, 2026 · from the browser extension POC (`apps/extension/`)

This file lists what the POC proves, what it fakes or skips, and what the full MVP needs. Keep the spec's rule at every choice: take the more reliable option, keep latency low, and run steps in order only where they depend on each other.

## 1. What the POC proves

| Claim | Evidence |
| --- | --- |
| Ranking and the chip fit the 50 ms trigger-to-chip budget | 7 to 10 ms rank plus render, measured in headless Chromium |
| Steps without dependencies run in parallel | 2 chained dry-run steps took about 510 ms, against 800 ms one after the other. The scheduler limits are 4 nodes per run and 2 per plugin |
| The trust controller follows the spec | Unit tests cover the τ moves, clipping to 0.3 to 0.9, spacing from 30 s to 30 min, and the 7-day pauses after 4 dismissals or 2 undos |
| A keyboard-only loop is workable | Tab, Tab, Esc, Alt+1 to 3, Shift+Tab, Alt+Z all pass end to end |
| No answer text stays on the device | The e2e test checks that stored events, the profile and the undo log hold no answer text |
| Tokens are kept away from content scripts | AES-GCM in the extension-origin IndexedDB, with a non-extractable key |

Not proven: anything on the real chatgpt.com and claude.ai, the real APIs, real users, or learning at scale.

## 2. Shortcuts the POC took, and their MVP replacements

| POC shortcut | Risk | MVP replacement |
| --- | --- | --- |
| Hard-coded selectors in `content/adapters.js` | Breaks silently when ChatGPT or Claude changes its markup | **Signed adapter config**, shipped separately from packs and hot-patchable. `health()` per site leads to "Paused on ChatGPT". Synthetic canaries run against the live sites every hour (section 6) |
| Pack v0 lives in code (`WORKFLOWS`, rule priors) | No way to update it without a store release | **Signed workflow packs**: Ed25519 2-of-3 signatures, `contentSha256`, monotonic version, revocation list, expiry, `minClient`, staged rollout of 1/10/50/100% with 24 h soaks, and the last two good packs kept for rollback |
| Regex features plus a hand-tuned linear prior | Mis-fires on non-English text and ignores context | A hashed character n-gram linear classifier (about 2 MB) for intent, language-agnostic, plus a WASM ranker over a profile snapshot. Calibrate P(accept) with isotonic or Platt scaling per workflow |
| A blended Beta-style posterior per workflow | Ignores context × user interaction | A per-user logistic layer on features × workflow, warm-started from the pack prior. Keep the Beta posterior as a fallback while n is under 20 |
| `chrome.storage.local` for the profile and events | Not encrypted at rest, and the quota is shared | The spec's 4 encrypted IndexedDB stores (`events`, `profile`, `actions`, `packs`) under a non-extractable key. Uninstall destroys the key |
| "Demo spacing" on by default | Hides real chip fatigue | Off by default. Show the learned spacing on the profile page |
| Triggers are only "on finish" or "on copy/select", decided from 5 samples | Too coarse | The spec's decayed per-workflow gap distribution (median, p80). Stay silent when the user's median is under 2 s, and offer the next chained step when it is usually due |
| No slot editing in the preview | "Heavy edit" (+0.6) is never seen | Editable fields in the preview (title, team, repo, labels, doc) with arrow and Space, and a heavy-edit signal when more than half the fields change |
| Slot memory is "last used" | Wrong team or repo for mixed workloads | Per-context slot choice, prefilled only at 0.7 confidence or more (spec), keyed on salted entity hashes |
| Chained steps are always independent | No ordered graphs | Value provenance is now recorded (`lib/provenance.js`, ADR 0010); the miner must use it. Full `WorkflowGraph` support: ports, ordered edges (step 2 needs step 1's id), async `summary` nodes feeding a `join`, depth 4 or less, validation before preview |
| Linear personal key and GitHub PAT pasted into options | High-friction setup, broad and long-lived tokens | Linear OAuth (`read`, `write`) and a GitHub App (Issues read/write, Metadata read, picked repos) with refresh tokens. Revoke on delete |
| Google needs the user's own OAuth client ID, else docs.new | Not shippable | A Butler-owned OAuth client that passes Google verification for `drive.file`, plus a Docs-API Markdown-to-structure writer (the POC appends plain text) |
| The undo log keeps handles only | Some undos are impossible after edits | Keep the spec's 7-day payload log for idempotent retry. Undo checks the current state before reversing ("issue already edited, archive anyway?") |
| Idempotency is not handled | A Tab during a slow network can double-create | Idempotency keys per node (`act(a, key)`), and dedupe by key in the worker |
| No express run, no Alt+B palette, no voice | Missing P0 and P1 UX | See section 3 |

## 3. Still to build

1. **Signed packs and the verifier** (P0). Covered in section 2. Include key management (offline HSM, two-person rule, a root key that can rotate signing keys) and a client test suite for each of the 6 verification rules, including downgrade and replay.
2. **Opt-in private aggregation.** This needs:
   - an OHTTP relay, and reports without a user id;
   - local DP with ε = 1 per report, at most 2 a day, capped at ε = 8 per rolling 7 days and enforced in the client;
   - a Count-Mean Sketch over about 200 action tokens;
   - randomised response on pack outcomes.
3. **Library shapes with the 20-contributor minimum.** Shapes are canonical hashes (node kinds, plugin, action, edges, one coarse timing bucket per edge). A rotating token per pack cycle feeds a count of distinct tokens plus Laplace noise (ε = 1), and a shape ships only if the noisy count is 20 or more. Pack v0 is exempt. Decide (open question) whether the beta uses shuffle-model DP or secure aggregation, because local DP at ε = 1 needs about 10k contributors for rare n-grams.
4. **Coarse timing buckets** (<10 s, 10–60 s, 1–10 min, >10 min). These are the only timing that leaves the device. New users start from the matching shape's bucket and switch to their own timing after about 10 runs.
5. **Discovery channel.** At most one per week, it needs a pack prior of 0.6 or more, and "Not for me" retires it.
6. **Mining personal workflows.** The same sequence 3 or more times in 7 days, across 2 or more days, triggers a one-time "Save this workflow?". Mining runs only on `chrome.idle` with the device on power.
7. **"Save as a workflow?"** after the same chain runs 3 times. A saved chain becomes one chip.
8. **Alt+B palette** (remappable) and **Alt+/** full guide. Hints already fade after 5 uses.
9. **Express run** after 20 clean runs. Settle the open question first: switch automatically or only offer it.
10. **Voice (P1).** Push-to-talk on Alt+V and a keyword-spotting model of 5 MB or less in an offscreen document. Audio is held in memory for 3 s or less. Commands apply in 150 ms or less at p95, and recognition below 0.8 confidence asks to confirm. Command words ship per language in the pack.
11. **Onboarding.** Connect apps one at a time, pre-tick the starting workflows, offer a practice chip, and include a sharing toggle (off by default) with "see exactly what is sent".
12. **Plugin interface.** Move the POC's plugin objects onto the spec's `ButlerPlugin` (`observe`, `preview`, `act`, `undo`, `health`) with versioned manifests. Do it before adding a fourth plugin.

## 4. Security and privacy hardening

- **Threat model first.** The threats to cover:
  - a malicious page reading Butler's DOM;
  - a compromised pack server;
  - a stolen device profile;
  - a supply-chain attack through extension updates;
  - prompt-injected AI answers that steer actions, for example an answer that says "file this to repo X".
- **Injected answers.** Slot values come from user history and settings, never from answer text, except title and body. Show the target (team, repo, doc) prominently in the preview, never auto-run on the first use of a target, and cap body size.
- **The closed Shadow DOM is not a security boundary.** The page can still synthesise key events. Check `event.isTrusted` on captured keys, and never run on a keyboard event the page dispatched.
- **Remove or gate the test hook.** The `butler:probe` hook lets the page read the chip's text. Strip it from release builds or keep it behind a dev flag.
- **Minimum permissions.** Use `optional_host_permissions` per plugin, requested when the user connects that plugin. Drop `clipboardWrite` if the docs.new fallback goes.
- **CSP stays strict.** No remote code, and no `eval`, which also keeps Web Store review simple.
- **Delete.** Delete must also revoke the OAuth tokens on the server side (Linear, GitHub, Google revoke endpoints) and rotate the salt for `entityHash`.
- **Logs.** Add a lint rule or test so that no `console.*` call logs answer text.
- **Retention.** Prune events after 30 days and the undo log after 7 days on a timer. Today pruning happens only when something is written.
- **Store listing.** Declare a privacy policy and the Chrome Web Store "limited use" disclosures for the AI-site host permissions.

## 5. Latency and reliability

- The MV3 service worker sleeps after about 30 s, and waking it costs 100 ms or more. Rank only in the content script, as the POC does. Keep the snapshot warm through `storage.onChanged`, and measure cold-start runs separately.
- Answer-finish detection uses a 600 ms stability window. Make the window learned per site, and log how often finishes are missed or come early, using health counters only.
- The site's own Tab behaviour: users who Tab between fields in the composer will collide with Butler. Measure the "typed past it" rate, and consider capturing keys only when focus is outside the composer, or after the first chip.
- Respect API rate limits: Linear complexity points, GitHub's secondary limits. Back off on 429 with jitter, and show the receipt as "queued".
- Partial failure: retry each step, keep finished steps, and show dependants as skipped. This is already in the scheduler; it needs UI for "Retry".

## 6. Testing plan

| Layer | What | Where |
| --- | --- | --- |
| Unit | Trust controller, spacing, pauses, timing, ranker calibration, graph validation, pack verifier (signatures, downgrade, expiry, revocation) | CI on every PR (`npm test`) |
| Contract | Each plugin against recorded fixtures of the real APIs, plus a nightly live run against sandbox accounts in Linear, GitHub and Google | CI plus a nightly job |
| Headless e2e | The POC's `test/e2e.js`: fake sites, mocked APIs, no external network | CI |
| Live-site canaries | Load the real chatgpt.com and claude.ai with a test account, check that the adapter's `health()` passes and a finish is detected | Hourly. Alert, then hot-patch the adapter config |
| Latency | p95 trigger-to-chip on a 2021 mid-range laptop profile, with CPU throttled 4× | CI perf job with a budget gate of 50 ms |
| Privacy | Assert that no answer text appears in stored data, that requests go only to allowlisted hosts, and that a DP report has the right size and distribution | CI |
| Beta | 300 to 500 users. Targets: 35% acceptance, 15 accepted actions per user per week, on-time share of 70% or more, undo rate under 1.5× baseline | Opt-in aggregates only |

## 7. Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| ChatGPT or Claude DOM changes break capture | High | Signed adapter config, canaries, a pause message in the toolbar, and fallback detection by answer growth |
| AI sites object to extensions reading their pages | Medium | Read only, no automation, user-initiated actions only, and clear store disclosures |
| Chip fatigue makes users switch Butler off | Medium | Learned spacing, pauses, and silence when the user's median gap is under 2 s. Track ignore and dismiss rates per cohort |
| Too few beta contributors for useful DP | High | Hand-written pack v0. Shape library with a k of 20. Decide between shuffle DP and secure aggregation early |
| Google verification for `drive.file` | Medium | Start verification in week 1. Keep the docs.new fallback |
| Prompt-injected answers steering actions | Medium | Slot rules in section 4, a visible target, and no auto-run on new targets |
| Token scope creep, or tokens leaking | Low to medium | OAuth with minimum scopes, encrypted storage, revoke on delete |

## 8. Open decisions to carry into the MVP

1. Should express run switch on automatically after 20 clean runs, or only be offered?
2. Local DP alone, or shuffle-model DP or secure aggregation for the beta?
3. Should an accept followed by heavy edits in Linear or GitHub within minutes (seen through the APIs) count as a hidden partial undo in the trust controller?
4. Should Butler capture Tab while the user's focus is inside the site's composer?

## Repo layout

- `apps/extension/`: the POC source (load unpacked; see its `README.md`)
- `plans/`: this file, the PRD, Architecture, Technical spec, Roadmap, UX, Roadmap to first paying user, and the team plan
- `plans/assets/chip-preview.png`: the preview chip from the headless run
- `packages/packs/` and `demos/dogfood/`: pack tooling and the dogfood loop

## Done since the handoff

- `event.isTrusted` checks on every captured input, and the `butler:probe` hook gated and stripped from release builds (ADR 0009).
- Opt-in team dogfood export and the pack v0 builder, signer and verifier (ADR 0008).
