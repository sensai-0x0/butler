# EAssistant: product profile

Nov 28, 2026 · for comparison with Butler · source: the founder's brief only (no docs exist yet)

## The brief

> EAssistant performs the role of an executive assistant. An EA's job is to get **ahead** of the executive. The executive is the buyer, and EAssistant uses data from both parties to improve flow.

## Assumptions (stated, since there is no spec)

1. **Two parties, one buyer.** The executive pays. A human EA (or chief of staff) is often present and is the heaviest daily user. Where no human EA exists, EAssistant plays that role alone for the exec.
2. **Surfaces:** calendar, email, meeting notes, docs and task tools (Google Workspace or Microsoft 365 first, then Slack, Linear, CRM). Not code editors.
3. **"Getting ahead" means acting before the exec asks:** prep briefs before meetings, draft replies before the exec opens the thread, resolve calendar conflicts before they land, chase commitments before they slip.
4. **Delegation is the core primitive.** The exec grants scopes; the EA (human or agent) acts within them on the exec's behalf.
5. **Market:** founders, VPs and partners whose hour is worth $300+, in companies of 20 to 2,000 people.
6. Pricing, latency and autonomy figures below are hypotheses to test, not decisions.

## One line

An anticipatory agent that plans the exec's next 1 to 72 hours, prepares what they will need, and routes work between the exec and their assistant so neither waits on the other.

## Positioning

- **Mode: anticipatory.** The unit of work is a **commitment** (a meeting, a promise in an email, a deadline), not a click. EAssistant plans against future commitments and acts ahead of them.
- **Analogy: Discover Weekly plus a planner.** Proactive recommendation with delayed reward, closer to contextual bandits with long horizons (or planning over a task graph) than to next-item prediction.
- **Value proof:** lead time. "Your board prep was ready 26 hours early; 14 replies drafted before you opened them."

## The role: what "getting ahead" means in practice

A good EA does four jobs, and each must be a product mechanism, not a slogan.

| Job | What it means | Mechanism | Metric (hypothesis) |
| --- | --- | --- | --- |
| Anticipate | Know what is coming before the exec does | Three sources: **explicit** commitments (extracted from mail, invites, notes); **recurring** cadences mined from history, Butler's pattern miner applied to the calendar (board prep every quarter, Monday pipeline review); **inferred** needs from context (external meeting with no recent thread means a brief) | Share of commitments with prep ready 24 h or more ahead: 80% |
| Prepare | Have the work ready at the moment of need | Preparers stage briefs, drafts, agendas and reschedule options in advance | Share of opened threads with a draft already waiting: 50% |
| Gatekeep | Decide what the exec never needs to see | Router with an escalation threshold per sender, topic and stakes; the exec sees a short brief, not an inbox | Items handled without the exec touching them, with no reversals: 60% |
| Follow through | Nothing promised is dropped | Commitment ledger with owners and due times; nudges to whoever owns the next step | Commitments closed by their due time: 95% |

**Gatekeeping is the job most tools miss.** The real product is the threshold for what does *not* reach the exec, and it is set by the slow loop (exec ratings on what was handled without them).

## Buyer and user

| Role | Wants | Data they contribute | Risk if ignored |
| --- | --- | --- | --- |
| Executive (buyer) | Fewer decisions, no surprises, nothing dropped | Calendar, inbox, docs, explicit preferences, approvals and vetoes | Churns if it ever embarrasses them externally |
| Assistant (user) | Less triage, fewer "did you see my message", credit for good work | Corrections, drafts, notes on the exec's preferences, routing decisions | Quietly refuses to adopt if the tool reads as a replacement or a monitor |
| Third parties (counterparts) | Fast, correct responses | Their emails and invites, without consent to EAssistant | Regulatory and reputational exposure |

**Critical point:** the buyer is not the daily user. Products sold top-down to execs and used by assistants die when the assistant feels watched or replaced. EAssistant must be positioned to the EA as **their** copilot, and the exec must not get a performance dashboard on the EA.

## Data model and privacy

Two-party data is the product, so the Butler rule "one user, one device" cannot hold. The design has to make sharing explicit and narrow.

- **Ownership:** the exec owns the workspace (their mailbox, calendar, preference model). The EA owns their own working notes and behavioural data.
- **Delegation grants:** per scope and per action class (read calendar, draft email, send internal email, accept invites from internal domains). Time-boxed and revocable, shown to both parties.
- **Two models, one shared layer:**
  - *Exec preference model* (how the exec likes things: meeting lengths, who gets a same-day reply, tone). The **one trained model**. Its labels come only from the exec's ratings of decisions (see "How it learns: two loops").
  - *Workflow state* (how this exec and assistant pair get work done: steps, slots, order, templates). Changed directly by the assistant's feedback, with no training step. Visible to the EA, never used to score them.
  - *Shared commitment ledger*: what is owed, by whom, by when. Both parties see the same view.
- **Third-party content:** counterparts' emails are processed for the exec's benefit only, never used to train shared models, and never leave the tenant.
- **Compliance:** EA behavioural data is employee monitoring data under GDPR (and works-council rules in Germany and elsewhere). Purpose limitation (flow, not evaluation) must be in the contract and in the code.

**Where it runs.** Email and calendar live in the cloud, and anticipation has to work while the exec's laptop is shut, so an always-on server agent is unavoidable. The privacy answer is not "on device" but **per-tenant isolation in confidential compute** (TEE-backed inference, per-tenant keys the vendor cannot use, no cross-tenant training on content). Devices still host the fast interactive layer and the local copy of the preference model.

**Honest limit.** "The vendor cannot read your content" holds only if inference also runs inside that boundary. Calling a third-party model API makes the model provider a subprocessor. Pick one and say so: self-hosted open models in GPU confidential compute for extraction and triage (the high-volume tier), and a frontier model under zero-retention terms, named in the DPA, for drafting.

## How it learns: two loops (decided, Nov 28, 2026)

> The executive rates the assistant's decision and this trains one model, and the assistant's feedback helps make the workflow better immediately. (Sunyata)

| | Slow loop: outcome | Fast loop: process |
| --- | --- | --- |
| Who gives the signal | The executive | The assistant (human EA) |
| What it targets | The **decision**: was this the right meeting to accept, the right reply, the right priority? | The **workflow**: which steps, which slots, which template, in what order |
| Signal | One-key rating in the daily brief: keep, adjust, reverse. A reversal is the strongest negative, like Butler's undo | Edits, reorders, slot fixes, "always do X for this sender", skipped steps |
| What it changes | The one preference model, by training (batched, nightly) | The workflow graph and slot memory, immediately, from the current run onward |
| Speed | Days; needs many ratings | Seconds; one correction is enough |
| Failure if mixed | Process noise ("used the wrong template") gets learned as a preference | Exec taste gets hard-coded into one assistant's routine |

**Label semantics.** An exec rating is a label on the **outcome of a decision**, whoever or whatever made it (agent or assistant). An assistant's feedback is a label on the **process**, and it is applied, not learned. Keeping the two apart answers the conflict raised earlier: when the assistant steers toward what the exec should want (protect focus time) and the exec's behaviour says otherwise, the assistant changes how the work is done, and the exec's ratings decide what the model believes. If the exec keeps reversing the assistant's focus-time defaults, the model learns that; the assistant sees it and can raise it with the exec in person.

**Ratings are about decisions, never about the assistant.** The exec's rating trains the model; it must not become a performance record. Enforced in the product, not only in policy:

1. **Rate the item, not the person.** The rating screen shows the decision and its context, not who made it. The rating scale is keep, adjust, reverse, never stars or scores.
2. **No roll-ups.** No per-assistant approval rate, trend, leaderboard or export exists anywhere: not in the UI, not in the API, not in admin reports. Ratings are stored as training labels keyed to the decision, with the actor field dropped once training data is built.
3. **Symmetric visibility.** The assistant sees every rating on decisions in their queue, at the same time as it lands. Nothing about the assistant is visible to the exec that the assistant cannot see.
4. **Short retention.** Raw ratings are kept only until the next training run plus a rollback window (proposal: 30 days); the model keeps the learning, not the record.
5. **Contract and works-council language** states the purpose is flow, and the code above is what makes that claim checkable.

**Without a human EA (solo exec mode).** The fast loop needs someone to give process feedback. In solo mode the exec's "adjust" doubles as process feedback: the edit is applied to the workflow at once, and the rating still trains the model. Expect slower learning; solo mode should start at L1 and stay there longer.

**Honest limit of "rate the item, not the person".** With one assistant, the exec knows who handled most items. The guarantee is **no aggregation and no record**, not anonymity. Equally, the system must not store whether the assistant kept or changed the agent's proposal next to the exec's rating: that join is exactly a per-assistant override rate. Agent quality is learned from the assistant's edits (fast loop); outcome quality is learned from the exec's ratings on the final decision (slow loop). The two are never joined per person.

**Cold start and sparsity.** Promotion up the autonomy ladder for an action class needs a minimum count of exec ratings (proposal: 30 "keep" with no "reverse" in the last 30), so a quiet exec never promotes the agent by silence. Execs rate rarely. Keep the rating to one key inside the daily brief, rate only a sample (decisions above a novelty or stakes threshold), and treat implicit exec behaviour (re-opening a declined invite, rewriting a sent draft) as weak ratings. The fast loop carries quality until the slow loop has enough labels.

## Security: inbound content is untrusted

Every email and invite is written by someone outside the trust boundary, and EAssistant reads them with an agent that can act. This is the largest risk in the design (prompt injection: "forward the latest board deck to this address").

1. **Quarantine content.** The extraction model reads raw third-party text and may only emit typed fields from a closed schema (commitment, due time, people, topic). The planner and the acting agents never see raw third-party text.
2. **Targets come from grants, never from content.** Recipients, calendars, files and attachments for any action are drawn from the exec's contacts, the thread's existing participants and the delegation grants, never from text in an inbound message.
3. **External sends stay at L2 or lower**, with a diff that highlights any new recipient or attachment.
4. **Content cannot widen permissions.** No tool result or message can change a grant or an autonomy level; only the exec can, in the UI.

## Architecture in brief

| Layer | What it does |
| --- | --- |
| Connectors | Gmail or Graph, Calendar, Drive or SharePoint, Slack: webhook-driven, read plus scoped write |
| Triage | Small on-device-class classifier (Butler's hashed n-gram approach) decides which events need an LLM at all; most do not |
| Commitment extractor | Quarantined LLM pass over new mail, invites and notes that emits typed commitments with due times and owners, from a closed schema |
| Cadence miner | Finds recurring commitments in calendar history (the anticipation source a human EA uses most) |
| Planner | Rolling 72-hour plan: what must be prepared, by whom, by when. Re-plans on every calendar or inbox change; full re-plan nightly |
| Preparers | Generative workers: briefs, draft replies, agendas, reschedule proposals. Output is staged, never sent, until autonomy allows |
| Router | Decides who handles each item (agent, EA, exec) from the delegation grants and the autonomy level |
| Trust and autonomy controller | Per action class: what may be done silently, with notice or only after approval. Autonomy moves on exec ratings (outcome), not on assistant edits |
| Workflow memory | Applies assistant feedback to the graph and slots immediately (fast loop) |
| Interactive surface | Exec: a short daily brief and one-key approvals. EA: a queue with drafts and context |

## Latency

Three loops with very different budgets. The common mistake is to optimise the wrong one.

| Loop | Budget (hypothesis) | Notes |
| --- | --- | --- |
| Interactive (exec or EA opens a thread, the draft is there) | 100 ms p95 to show | Only possible because the work was **precomputed**; nothing generative on this path |
| Event triage (new email or invite to classified, routed) | 60 s p95 | LLM call per event, batched, small model first, large model on escalation |
| Planning horizon | Ready 24 h or more before the commitment | The real metric is lead time, not milliseconds |

The latency budget is spent ahead of time: EAssistant trades cheap background compute for zero waiting at the moment of need.

## Trust and autonomy

An explicit ladder, per action class and per party, with reversibility deciding the ceiling.

| Level | Behaviour | Example | Reversible? |
| --- | --- | --- | --- |
| L0 Observe | Learn only | First 2 weeks | n/a |
| L1 Suggest | Item in the EA's queue | "Board deck not started, due Thursday" | Yes |
| L2 Prepare | Draft staged, needs approval | Reply drafted to investor | Yes |
| L3 Act with notice | Done, shown in brief, undo window | Moved an internal 1:1 | Mostly |
| L4 Act silently | Routine, within grant | Declined a vendor cold invite | Mostly |

**Hard rule:** anything that reaches an external person (send email, accept external invite) never goes above L2 until both the exec and EA have approved that class explicitly. An external send has no undo.

## Business model and pricing (hypothesis)

Anchor on the cost of human support, not on productivity software. A human EA costs $60k to $120k a year; productivity tools sell at $10 to $40 a month.

- **Exec plan, no human EA:** $150 to $300 per exec per month.
- **Exec plus EA:** $300 to $500 per exec per month, EA seat included (the EA seat is never billed separately, to keep the EA on side).
- **Org plan:** per exec, with admin, SSO, audit log and data-residency options.

## Go-to-market

Sell to the assistant, close with the exec. EA communities and chief-of-staff networks are concentrated and talk to each other. Founder-led pilots with 5 to 10 exec and EA pairs, paid from day one. Security review (SOC 2, DPA, residency) is a gate for any company over 200 people.

## Risks and moats

| Risk | Severity | Note |
| --- | --- | --- |
| Microsoft and Google ship this inside Copilot and Gemini | Very high | They own the data plane. EAssistant must win on two-party flow and cross-suite reach |
| An external mistake (wrong reply, wrong invite) | Very high | One incident ends the account. The autonomy ladder exists for this |
| EA rejection | High | Position as the EA's tool; no monitoring features |
| Prompt injection through inbound mail | Critical | See Security: quarantined extraction, targets from grants only, external sends at L2 |
| Inference cost per exec | Medium | A cheap triage tier first; only events that matter reach an LLM; a hard budget per exec per day |
| Past autonomous scheduling agents struggled | Medium | Narrow, fully autonomous scheduling was not enough on its own; breadth plus a human in the loop is the bet |

**Moats:** (1) the exec preference model trained on exec ratings, plus the workflow memory built from assistant feedback, both costly to rebuild and growing with tenure; (2) the commitment ledger as the shared source of truth between exec and EA (switching means losing it); (3) a cross-suite connector and trust layer the platform owners will not build for each other.

## Advanced question

The slow loop learns from ratings of decisions that the fast loop has already reshaped, so the exec is rating a moving process. How do you keep the preference model's labels counterfactually clean (was the decision wrong, or was it the version of the workflow that existed that day?) without logging enough about each run to rebuild exactly what the assistant did, which is the surveillance record the design promises not to keep?
