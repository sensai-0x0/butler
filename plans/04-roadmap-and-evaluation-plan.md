# Butler MVP: Roadmap and evaluation plan

Nov 28, 2026 · @Sunyata

## Roadmap

The MVP takes 20 weeks from kickoff: 12 weeks to build the on-the-fly workflow graph engine, three workflows and the signed shared-learning pipeline, then an 8-week private beta that decides go or no-go against the PRD targets.

*[Diagram: MVP roadmap · 5 phases, 20 weeks, 5 gates. See the live doc for the drawing.]*

One workflow works end to end (M1) before breadth (M2), and the pack signing and rollback path is drilled (M3) before any real user depends on it.

## Milestones

The plan assumes a team of four (listed below) and counts in weeks from kickoff; each milestone has an exit gate that must pass before the next starts.

| Milestone | Weeks | Deliverables | Exit gate |
| --- | --- | --- | --- |
| M0 Foundations | 1 to 3 | Event schema v1, read-only ChatGPT and Claude adapters with health checks, encrypted profile store, Rust/WASM engine skeleton, latency harness | Events captured on both AI sites; nothing outside the schema stored (audit test) |
| M1 First workflow | 4 to 6 | W1 Answer to Linear issue end to end: Linear plugin, ranker v1, per-workflow trust controller, chip with full keyboard control and key hints, preview, undo. Hand-authored signed pack v0. **Value provenance** on the device (which step's output feeds the next), so mined and saved workflows get real dependency edges (ADR 0010) | Team dogfood: 50 ms p95 met; W1 acceptance 30% or more; 80% of responses by keyboard |
| M2 Workflow graphs | 7 to 9 | W2 Answer to GitHub issue, W3 Chat to doc, GitHub and Google Docs plugins, workflow graph engine (dependency-ordered steps, parallel independent branches, async summary nodes) with chaining by Shift+Tab, Butler palette, profile page with export, delete and trust reset | 3 workflows live; no duplicate writes in 1,000 fault-injected runs; a summary node never delays an ordered step |
| M3 Shared learning and voice | 10 to 12 | Local DP telemetry with OHTTP relay, pack training (including default τ, anonymised workflow shapes with a 20-contributor minimum), 2-of-3 signing, staged rollout, revocation and rollback. Opt-in push-to-talk voice with on-device keyword spotting | Rollback drill passed on all test clients within one 6 h check-in; voice 150 ms p95 and 95% or more command accuracy; privacy review passed |
| M4 Private beta | 13 to 20 | 300 to 500 invited users, Chrome Web Store unlisted, pack v1 learned from beta aggregates | PRD targets: 35% acceptance, 30% coverage, 60% explicit responses, 40% week-4 retention |

**Bootstrapping the shared prior.** Until enough users contribute, there is nothing private to learn from. Pack v0 is therefore written by hand from dogfood and expert judgment, and pack v1 is the first one learned from beta aggregates. The same signing and rollout path is used for both, so it is tested before it matters.

## Evaluation plan

Because the engine only ever sees typed events, prediction quality can be measured offline by replaying event logs, without storing any user text.

**Offline (every ranker or pack change)**

| Measure | What it tells us | Bar to ship |
| --- | --- | --- |
| Hit rate at 1 and at 3 for the next action | Is the top suggestion right? | HR@1 0.40 or more, HR@3 0.65 or more on dogfood replay |
| Calibration error (ECE) of P(accept) | Can the trust controller's threshold mean what it says? | 0.05 or less |
| Coverage versus acceptance curve | Cost of silence versus cost of noise | Operating point per workflow documented; pack default τ set from it |
| Trust controller simulation: replay logged responses through the controller | Does τ settle, and does it settle where the user's responses say it should? | Settles within 30 shown suggestions; acceptance within 5 points of its equilibrium; undo-heavy users end with fewer suggestions than dismiss-heavy ones |
| Cold-start curve: HR@1 after 0, 5, 20, 50 personal events, with and without the pack prior | Proves the shared-workflow decision pays off, and shows when the prior should fade | Prior must win at 0 to 20 events and not lose after 50 |
| Off-policy estimate (self-normalised inverse propensity) from logged suggestion probabilities | Predicts online acceptance of a new policy before it ships | Estimate within the 95% interval of the current policy or better |

**Interaction tests (M1 to M3).** Keystroke-level timing of run, skip and chain against the mouse baseline (target: run in one key, chain in two); a shortcut-conflict sweep across the five supported sites; voice command accuracy of 95% or more on a recorded set across accents and background noise, with false activations under 1 per hour of push-to-talk use.

**Workflow graph and library tests.** Provenance: on replayed dogfood sessions with hand-labelled edges, inferred edges must reach precision 0.95 or more (a wrong "independent" is the costly error) and recall 0.7 or more; zero ordering violations in runs built from inferred edges. Graph runs: median wall-clock time of a chained run must beat running its steps one after another by 30% or more where branches are independent, with zero ordering violations. Activity-matching lift: in replay, library shapes matched to the user's own activity must raise discovery acceptance over unmatched ones by 20% or more. Library growth: the number of shapes passing the 20-contributor rule per pack cycle is tracked from the beta's first cycle. Timing: in replay, chips timed from each user's own step gaps must beat a fixed "show on trigger" policy on acceptance, and the beta tracks on-time share (target 70%).

**Online (beta)**

- 10% holdout runs with personal learning only (no pack prior) for the first 4 weeks, to measure the prior's real value.
- Real-user latency monitoring of the 50 ms p95 budget, per device class.
- PRD guardrails: undo rate 5% or less, ignore and dismiss rate 50% or less, week-1 mute rate 15% or less. Trust is tracked as a pair, acceptance (trust) against coverage (helpfulness), per user and per workflow, so neither can improve by quietly sacrificing the other. Explicit response rate and keyboard or voice share are tracked per workflow; a workflow with many ignores gets its chip and key hints reviewed before its threshold is blamed.

**Privacy**

- Client-side privacy accountant tested against the ε caps; reports beyond budget must be impossible, not just unlikely.
- Canary test: test devices inject unique fake sequences; none may ever appear in a pack.
- Capture audit: an automated crawl checks that no free text reaches the `events` store.

**Pack safety (before signing)**

- Replay the candidate pack on held-out logs; ship only if the offline bars hold and the shift in top suggestions versus the current pack stays under a set bound (KL divergence per context bucket).
- Static checks: no new action types, permissions or sites (also enforced on the device).

## Risks and mitigations

| Risk | Likelihood | Impact | Mitigation | Owner |
| --- | --- | --- | --- | --- |
| ChatGPT or Claude UI change breaks capture | High | Medium | Read-only adapters, so a break only silences suggestions; signed adapter config hot-patch and health checks | Extension engineer |
| Beta too small for local DP to learn rare workflows | High | Medium | Hand-authored pack v0; only frequent sequences in pack v1 | ML engineer |
| A bad pack degrades suggestions for everyone | Medium | High | 2-of-3 signing, staged rollout with auto-halt, revocation, keep last two packs | ML engineer |
| Trust controller turns too quiet, users forget Butler | Medium | Medium | τ capped at 0.9, coverage tracked as a guardrail, alternatives list stays one key away | ML engineer |
| Chrome Web Store review delays | Medium | Medium | Optional per-site permissions, unlisted listing first, privacy policy ready by M2 | PM |
| MV3 service worker lifecycle breaks the latency budget | Medium | High | Ranker in content script; latency harness from M0 | Extension engineer |
| Feedback loop narrows suggestions to a few workflows | Medium | Medium | Exploration in the alternatives list, logged propensities, coverage tracked per workflow | ML engineer |

Replacing "Ask both" with "Answer to GitHub issue" removed the largest risk: Butler no longer types into AI sites, so all three workflows share one shape (read an answer, write through an official API) and one set of failure modes.

## Team

| Role | Focus |
| --- | --- |
| Extension engineer (TypeScript) | Adapters, chip, orchestrator, store compliance |
| Systems engineer (Rust) | WASM engine, profile store, latency harness, later the native host |
| ML engineer | Ranker, slot filler, DP telemetry, pack training and evaluation |
| PM and design (one person) | Workflows, suggestion etiquette, privacy copy, beta recruiting |

## Open question

The beta will tell us whether a suggestion was accepted, but not whether the user would have done the workflow anyway. Should we instrument a "counterfactual" holdout, where Butler silently predicts but does not show, to measure true time saved, knowing that it also spends privacy budget and makes the product worse for those users?
