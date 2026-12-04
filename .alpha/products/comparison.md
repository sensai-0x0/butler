# Butler vs EAssistant: comparative analysis

Nov 28, 2026 · reads with [butler.md](butler.md) and [eassistant.md](eassistant.md)

## Bottom line

They are the same engine pointed at two opposite moments. Butler reacts within 50 ms to work the user has started; EAssistant acts hours ahead of work the exec has not started. Build the engine once (graph executor, plugin contract, trust controller, signed packs), ship Butler first, and treat EAssistant as a second product with its own trust boundary, its own brand promise and a cloud runtime Butler must never depend on.

## Side by side

| Dimension | Butler | EAssistant |
| --- | --- | --- |
| Moment | After a trigger (copy, select) | Before a commitment (meeting, deadline, promise) |
| Recommender framing | Session next-item prediction with a strong prior | Proactive recommendation with delayed reward; planning over a commitment graph |
| Buyer | The user | The executive |
| Daily user | The user | The assistant, then the exec |
| Parties in the data | One | Two, plus third-party counterparts |
| Where it runs | Device only | Cloud agent (always on) plus device for the interactive layer |
| Privacy promise | Server never sees content or a profile | Vendor cannot read tenant content (confidential compute, per-tenant keys); no cross-tenant training on content |
| Models | Markov plus logistic ranker, rules, no generative model | LLM extraction, planning and drafting; small ranker for routing |
| Latency metric | 50 ms p95 trigger to chip | Lead time (24 h+ before need); 100 ms to show precomputed work; 60 s triage |
| Autonomy | Suggest and act on accept; express run after 20 clean runs | Ladder L0 to L4 per action class and party; external sends capped at L2 |
| Worst failure | A wrong Linear issue (undoable) | A wrong email to a board member (not undoable) |
| Price point (hypothesis) | $12 per user per month | $150 to $500 per exec per month |
| Sales motion | Self-serve, communities | Founder-led pilots; sell to the EA, close with the exec; security review |
| Main platform threat | AI vendors' native connectors | Microsoft Copilot and Google Gemini in the suite |

## Positioning: reactive capture versus anticipatory action

Butler's value is speed at the moment of intent; it is judged on acceptance and time saved per action. EAssistant's value is that the moment of intent never arrives unprepared; it is judged on lead time and on decisions taken off the exec's plate. That changes the core prediction problem: Butler predicts **the next action**, EAssistant predicts **what will be needed and by when**. Butler's PRD open question (next action versus whole workflow) resolves differently for each: Butler can stay with next action, EAssistant must plan whole workflows against deadlines.

## Data model and privacy: the deepest difference

Butler's privacy story works because there is one party and one device. EAssistant breaks both:

1. **Always-on.** Anticipation must run at 3 a.m. before a 9 a.m. board meeting. Email and calendar are server-side anyway. An on-device-only EAssistant cannot get ahead.
2. **Two parties.** The exec's data and the EA's behaviour meet in one model. Consent, delegation and purpose limitation become product features, not policy text.
3. **Third parties.** Counterparts never consented. Their content must stay inside the tenant and out of any shared model.

**Implication:** the Butler shape library (20+ contributors, coarse timing, local DP) transfers well to EAssistant **for workflow shapes only** ("prep brief 24 h before external meeting" is a shape). Content, preferences and relationships must never enter it.

## Architecture overlap

| Butler component | Reuse in EAssistant | Change needed |
| --- | --- | --- |
| Workflow graph model and orchestrator (DAG, joins, idempotency, undo in reverse order) | **Direct reuse** | Add a `deadline` on nodes and a `scheduled` trigger kind; run in the cloud as well as the extension |
| Plugin contract (`observe`, `act`, `health`, `manifest`) | **Direct reuse** | Add `principal` (on whose behalf), `actor` (who acts) and `reversibility` (undoable, compensable, final) to the manifest |
| Trust controller (τ, spacing, undo weighs most) | **Reuse the mechanism** | Becomes the autonomy controller: one τ per action class, moved by exec ratings only; assistant feedback goes to workflow memory instead (see two loops below); level changes need explicit consent, not only drift |
| Signed packs (2-of-3 Ed25519, staged rollout, rollback) | **Direct reuse** | Same trust chain for EA playbook packs ("board meeting prep") |
| Shape library (20-contributor floor, coarse timing) | Reuse for shapes | Contributors are tenants, not devices |
| Profile engine (shrinkage prior, Markov, logistic ranker) | Partial | Good for routing and timing; the planner and drafting need LLMs |
| Rust/WASM core | Reuse | Same crate compiled native for the server runtime |
| Event schema (`app`, `surface`, `verb`, `object`) | **Direct reuse** | Add `party` and `commitment_id` |
| Keyboard command set (run, skip, alternatives, chain, undo) | Reuse | Becomes the exec's approval surface in the daily brief |

**How much is really shared.** Less than the table suggests. Butler's hardest-won code (the 50 ms on-device ranker, site adapters, content-script snapshot) does not transfer, and EAssistant's hardest parts (quarantined LLM extraction, the planner, the cloud runtime) do not exist in Butler. The real shared core is four things: the graph schema and executor, the plugin contract, the trust controller mechanism, and pack signing. Scope the shared ADR to those four and promise no more.

**New for EAssistant:** mail, calendar and docs connectors with webhooks; commitment extractor; rolling planner; generative preparers; delegation and consent service; confidential compute runtime with per-tenant keys; audit log visible to both parties; cost controls for inference per exec.

## Two learning loops, mapped onto Butler

Decided for EAssistant: the exec's rating of the assistant's decisions trains **one** preference model (slow loop, outcome), and the assistant's feedback improves the workflow **immediately** (fast loop, process). Butler already has both loops; it just gets both signals from one person.

| Butler today | Signal | EAssistant equivalent | Who signals |
| --- | --- | --- | --- |
| Online logistic ranker and τ, moved by accept, ignore, dismiss, undo | Was this the right suggestion? (outcome) | Preference model and per-class autonomy, moved by keep, adjust, reverse | Exec |
| Undo (+1.0, strongest negative) | The action cost the user effort | Reverse (strongest negative) | Exec |
| Slot memory and preview edits (team, repo, labels, doc) applied on the next run | How should it be done? (process) | Workflow memory: steps, slots, templates, order | Assistant |
| Heavy edit (+0.6 on τ) | Mixed: both outcome and process | **Split:** an assistant's edit changes workflow memory only and does not move τ; only the exec's rating moves autonomy | Both, kept apart |
| Chains repeated 3 times become saved workflows | Process | Assistant corrections repeated 3 times become a saved rule | Assistant |

**The one change to Butler's model:** heavy edit is a single signal in Butler that means "wrong outcome" and "wrong process" at once. For EAssistant it must be split, because the two meanings come from different people with different authority. Build the shared trust controller with a `signal_target` field (outcome or process) from day one; Butler sets both for a heavy edit, EAssistant routes them separately. It is one field and costs nothing in Butler.

**Why the split protects the assistant.** If assistant edits moved τ, autonomy would read as a score of the assistant's judgement. With the split, autonomy depends only on whether decisions turned out right for the exec, ratings are keyed to decisions with the actor dropped, and no per-assistant roll-up exists (full rules in [eassistant.md](eassistant.md#how-it-learns-two-loops-decided-nov-28-2026)).

## Latency

Butler's discipline (nothing generative on the user-facing path, budget per stage, warm ranker) is the right discipline for EAssistant's **interactive** loop. The difference is where compute goes: Butler computes at the moment of the trigger because the trigger is cheap to predict from; EAssistant must compute ahead because LLM work takes seconds to minutes. The shared lesson: **the user should never wait for a model.**

## Trust and autonomy

Both learn trust from responses, and both treat undo as the strongest negative. Butler has effectively two levels (suggest, express run). EAssistant needs five, and its ceiling is set by reversibility, not by confidence. A generalised controller, built once, should carry: action class, party, reversibility, current level, τ and spacing. Butler only uses the first two levels; EAssistant uses all five. Building it this way now costs a few fields in the Butler spec.

## Business model and pricing

The price gap is about 20x ($12 versus $150 to $500) because the anchor differs: Butler is priced against seconds saved, EAssistant against human support cost. Butler's free tier exists to prove a habit; EAssistant should have no free tier and paid pilots from day one, because the cost per exec (LLM calls on every event) is real and the buyer has budget.

## Go-to-market, risks and moats

- **Different motions.** Butler is bottom-up and community-led; EAssistant is founder-led, high-touch and needs security paperwork. Running both with two people at once would stall both.
- **Shared risk:** platform owners closing the gap (AI vendors for Butler, office suites for EAssistant). Both answers are the same: own the cross-tool layer and the trust calibration, which no single platform has a reason to build for its competitors.
- **Brand risk.** Butler's promise is "the server never sees your content". EAssistant needs a server that processes content. Shipping both under one brand without a clear line will weaken Butler's strongest asset. Keep separate names, separate privacy pages and separate data planes.
- **Moats:** Butler's moat is architectural privacy and per-user timing; EAssistant's is the exec preference model trained on exec ratings, the workflow memory built from assistant feedback, and the shared commitment ledger. EAssistant's moat is stronger and arrives sooner, because the fast loop improves from the first correction while the slow loop accumulates outcome labels.

## Recommendations

1. **Ship Butler first.** It is specified, scoped to 3 workflows and already on a 32-week plan to first revenue. It is also where the shared engine gets hardened cheaply, on low-stakes, undoable actions.
2. **Build once, now, at almost no cost:** add `principal`, `actor` and `reversibility` to the plugin manifest; add `signal_target` (outcome or process) to trust-controller events; give every Butler action a `reversibility` class now (undoable, compensable, final), because Butler's own undo is weaker than it claims; add `party` to the event schema; generalise the trust controller to a per-action-class autonomy level (Butler uses L1 and L2 only); add `deadline` and `scheduled` to the graph model. Write these as an ADR before M1.
3. **Validate EAssistant in parallel with interviews only** (10 exec and EA pairs during Butler's P1 and P2), not code. The test: do EAs see it as their tool, and will execs pay $150+ for lead time?
4. **Start the EAssistant build after Butler's P4 gate** (35% acceptance, 40% week-4 retention). By then the graph engine, plugin contract and trust controller are proven in production.
5. **Bridge product:** Butler's open "founding team" offer (roadmap open question) is a natural first EAssistant pilot: one exec, one assistant, Butler's engine plus a calendar and email plugin, autonomy capped at L2.
6. **Never let Butler depend on EAssistant's cloud.** Shared code, separate runtimes.

## Sequencing

| When | Butler | EAssistant | Shared |
| --- | --- | --- | --- |
| Weeks 1 to 8 | Validate and prototype (P1, P2) | 10 exec and EA interviews; brief written as PRD | ADR: manifest, event schema and autonomy fields |
| Weeks 9 to 20 | MVP build (P3) | No code; design partner list; security plan | Graph engine, plugin contract, trust controller, pack signing |
| Weeks 21 to 32 | Beta, pricing, launch | Founding-team pilot on Butler's engine (L0 to L2, internal sends only) | Server-side build of the Rust core |
| After week 32 | Pro and Team growth | Cloud runtime, planner, confidential compute, paid pilots | Pack library for EA playbooks |

## Advanced question

If both products share one trust controller, should calibration transfer between them? An exec who also uses Butler has a measured tolerance for interruptions and an undo history; using it to seed EAssistant's autonomy level would shorten cold start, but it moves on-device Butler signals into a cloud product, which breaks Butler's core promise. Is there a privacy-preserving way (for example, a user-held, signed "trust credential" exported only on explicit consent) to carry trust across products without carrying data?
