# Design review: Butler and EAssistant

Nov 28, 2026 · checks each design against its own core concepts, ranks the weak spots, and proposes a fix for each · reads with [butler.md](butler.md), [eassistant.md](eassistant.md), [comparison.md](comparison.md)

## Verdict

**Butler** is coherent and mostly matches its concepts. Its weakest claim is the one it leads with: "n8n-style workflows built on the fly from behaviour". The miner finds linear sequences and has no way to learn data dependencies, so it cannot build the parallel graphs the product promises. **EAssistant** now reflects the EA role (anticipate, prepare, gatekeep, follow through), the exec as buyer, two-party data and the two-loop learning. Its weakest point is security: an agent that can act while reading mail written by strangers. The comparison overstated how much code the two share; that is corrected.

Severity: **Critical** means it can end the product or an account. **High** means a core promise fails as designed. **Medium** means it degrades quality or cost. "Fixed" means the fix is now written into the product docs in this PR; "Proposed" means it needs an ADR or a spec change in `docs/`.

## Concept check

| Butler concept | Reflected? | Notes |
| --- | --- | --- |
| On-the-fly n8n-style graphs from behaviour | Partly | User chains yes; mined graphs have no dependency edges (B1) |
| Authorised plugins only | Yes | Validation and pack limits are sound |
| Shared shapes matched to activity, 20+ contributors | Partly | The floor can be beaten by one device (B2) |
| Adaptive trust, undo weighs most | Partly | Depends on calibration that ~20 responses cannot give (B4); undo overstated (B3) |
| Timing on device, coarse buckets shared | Yes | Gap distribution and on-time share are well specified |
| Keyboard first, voice second | Yes | Key collision in editors (B6) |
| Parallel only when independent | Yes in the engine | But only for hand-written and chained graphs, because of B1 |

| EAssistant concept | Reflected? | Notes |
| --- | --- | --- |
| Get ahead of the exec | Now yes | Was only commitment extraction; now four jobs, three anticipation sources and lead-time metrics |
| Exec is the buyer, assistant is the daily user | Yes | Positioning to the assistant; EA seat never billed separately |
| Two-party data | Yes | Ownership, grants, third-party rules |
| Two loops (exec rating trains one model; assistant feedback fixes the workflow at once) | Yes, with two gaps | Solo mode and the override-rate join (E4, E5), both fixed |

## Butler weak spots

| # | Severity | Weak spot | Fix | Status |
| --- | --- | --- | --- | --- |
| B1 | High | **No dependency inference.** The miner sees `ai.answer.copy > linear.issue.create > gdocs.append` as a sequence, not as "the doc step used the issue's URL". Edges are defined as data dependencies, but nothing in the event schema records data flow, so mined workflows are either linear (no parallelism) or guessed (wrong parallelism) | **Value provenance on the device.** Hash (with the device salt) every value an action outputs (issue id, URL) and every value a later step consumes (a paste into the Doc). A match is a dependency edge; no match after N runs means the steps are independent and may run in parallel. Hashes stay on the device; shapes keep only the edge | Proposed (spec: event schema, pattern miner) |
| B2 | High | **Sybil on the 20-contributor floor.** Tokens are random and rotate each cycle, so one device or script can report a shape as 20 "contributors". That breaks both the quality bar and the privacy rationale for the floor | **Rate-limited anonymous tokens** (Privacy Pass style): the server blind-signs one token per install per cycle, issued only to installs with a valid store license or attestation. The server still cannot link reports. Damage stays capped because packs can only re-weight | Proposed (spec: shape library) |
| B3 | High | **Undo is weaker than claimed.** Closing a GitHub issue does not recall notifications or public visibility; archiving a Linear issue leaves notifications; deleting a Doc range fails if the doc changed. Undo is also the strongest trust signal, so a fake undo trains the wrong lesson | A **reversibility class** per action in the plugin manifest: undoable, compensable, final. A `final` action never gets express run, and the first write to a new public repo or shared doc needs an explicit confirm. Doc undo checks the revision and offers a manual fix if it moved | Fixed in docs here; proposed for the spec |
| B4 | Medium | **Calibration assumed.** "τ = 0.6 means 60% acceptance" only holds if the ranker is calibrated, and an online logistic model with ~20 responses per workflow is not | Calibrate per workflow on the device: a Beta posterior over acceptance per score bucket, seeded from the pack. The controller acts on the posterior mean. Add expected calibration error to the eval plan | Proposed (spec, eval plan) |
| B5 | Medium | **The copy trigger disappears** when Claude or ChatGPT writes to Linear or GitHub natively | A **connector-native trigger**: observe the AI app's own tool results (an issue was created from the chat) and offer the follow-on step (log it, link it, chain GitHub). Butler sits after native connectors instead of competing with them | Proposed (PRD) |
| B6 | Medium | **Tab collides with editors.** Linear's and Docs' editors use Tab for indent, and a chip can be visible while focus is in an editable field | Inside editable fields, accept moves to a key that does not conflict (proposal: Alt+Enter), shown on the chip; Tab stays the accept key everywhere else | Proposed (UX doc) |
| B7 | Medium | **Prior feedback loop** (the Architecture's open question): accepts caused by the prior retrain the prior | Report a one-bit propensity ("shown via discovery" or not) with shape counts, and keep a small fixed exploration budget in the discovery channel only | Proposed |

## EAssistant weak spots

| # | Severity | Weak spot | Fix | Status |
| --- | --- | --- | --- | --- |
| E1 | Critical | **Prompt injection through inbound mail.** Strangers write the content an acting agent reads | Quarantined extraction into a closed schema; planners never see raw third-party text; targets only from contacts, participants and grants; external sends at L2; content cannot change grants | Fixed in docs (Security section) |
| E2 | Critical | **"Getting ahead" was underspecified.** Only explicit commitments were covered, which is reactive with extra steps | Four jobs (anticipate, prepare, gatekeep, follow through); three anticipation sources (explicit, recurring cadences mined like Butler's miner, inferred context); lead-time metrics | Fixed in docs |
| E3 | High | **The privacy claim fails with third-party model APIs.** "The vendor can't read it" is false if inference leaves the enclave | Self-hosted models in GPU confidential compute for triage and extraction; a frontier model under zero-retention terms, named as a subprocessor in the DPA, for drafting | Fixed in docs |
| E4 | High | **The two loops break without a human EA.** In solo mode nobody gives process feedback | The exec's "adjust" also feeds the fast loop; solo mode starts at L1 and promotes more slowly | Fixed in docs |
| E5 | High | **The override-rate join.** Storing "the assistant changed the agent's proposal" next to the exec's rating creates a per-assistant performance metric by accident. Also, with one assistant, "rate the item, not the person" is not anonymity | Never join those two per person: agent quality comes from assistant edits, outcome quality from exec ratings. State the guarantee honestly: no aggregation and no record, not anonymity | Fixed in docs |
| E6 | Medium | **Exec ratings are sparse,** so the slow loop and autonomy promotion stall, or worse, promote by silence | Rate a sample (novel or high-stakes items), one key in the daily brief, implicit reversals as weak ratings, and a promotion floor (proposal: 30 keeps with no reverse) | Fixed in docs |
| E7 | Medium | **Inference cost.** An LLM on every event is costly | Cheap triage tier first (Butler's hashed n-gram classifier); a hard budget per exec per day | Fixed in docs |
| E8 | Medium | **Gatekeeping is under-measured.** The most valuable EA judgement (what never reaches the exec) is invisible in most metrics | Metric: items handled without the exec touching them, with no reversals. The slow loop sets the escalation threshold | Fixed in docs |

## Cross-product weak spots

| # | Severity | Weak spot | Fix | Status |
| --- | --- | --- | --- | --- |
| X1 | High | **Shared engine overstated.** The 50 ms on-device ranker and the cloud LLM planner share almost nothing | The shared core is four parts: graph schema and executor, plugin contract, trust-controller mechanism, pack signing. Scope the shared ADR to those | Fixed in comparison.md |
| X2 | Medium | **Same mechanism, different quantity.** Butler's τ measures how much interruption the user tolerates; EAssistant's autonomy measures delegated authority. Sharing code is fine; sharing calibration is not | Keep them as separate parameter families in one controller; never seed one from the other without explicit consent (see comparison's advanced question) | Noted |

## What to do next

1. Write one ADR before M1 covering B1 (provenance), B3 (reversibility) and the shared fields (`principal`, `actor`, `reversibility`, `signal_target`, `party`). These are cheap now and expensive after the beta.
2. Put B2 (anonymous tokens) in the spec before pack v1, which is the first pack built from beta aggregates.
3. Treat E1 as a gate: no EAssistant pilot reads a real inbox until the quarantine design has been red-teamed.

## Advanced question

B1's value provenance lets Butler infer dependency edges, but people often retype or paraphrase rather than paste, so exact-hash matching will miss many true dependencies. Could a small on-device locality-sensitive hash over normalised values (ids, URLs, titles) recover those edges at an acceptable false-positive rate, and how would you measure that rate without ever collecting the values themselves?
