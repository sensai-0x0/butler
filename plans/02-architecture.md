# Butler MVP: Architecture

Nov 28, 2026 · @Sunyata

## At a glance

Butler is a local-first recommender: capture, ranking and the profile all run in the browser, and the server only ships signed workflow packs and receives privacy-protected aggregates.

*[Diagram: Butler MVP architecture · device, server, plugins. See the live doc for the drawing.]*

Events flow left to right into the ranker; only an accepted action leaves the device, and it goes straight to that plugin's API or tab.

## Components

The engine is one portable Rust core compiled to WASM, so the same code runs in the extension now and in a native host at OS level later.

| Component | Responsibility | Technology (MVP) |
| --- | --- | --- |
| Site adapters | Content scripts per site. Turn DOM changes into typed events. Read-only on ChatGPT and Claude. | TypeScript, MV3 content scripts, optional host permissions per site |
| Event bus | Validate, timestamp and route events; drop anything not in the schema. | MV3 service worker, typed channels |
| Feature extractor | Turn an event plus nearby text into features (intent label, entity slots, embedding hash), then drop the text. | Rust/WASM SIMD; linear classifier over hashed character n-grams (about 2 MB, any language, under 3 ms); no GPU needed |
| Profile store | Decayed counts, sequences, per-workflow parameters, the action log. | IndexedDB, AES-GCM with a non-extractable WebCrypto key |
| Pattern miner | Find new repeated sequences on idle and propose them as workflows. | Rust/WASM in an offscreen document, chrome.idle |
| Ranker | Score candidate next actions for the current context. The only component on the 50 ms path. | Rust/WASM, under 1 MB, no network |
| Slot filler | Fill the chosen action (issue title, team, labels, doc target) for the preview. | Extraction rules (first heading or sentence as title, selection as body, last-used team, repo and labels), under 20 ms; no generative model in the MVP |
| Suggestion chip | Render the suggestion, alternatives and "Why this?". | Shadow DOM overlay, no page CSS leakage |
| Action orchestrator | Run accepted actions as parallel streams with preview, retries and undo. | Service worker DAG executor |
| Pack verifier | Verify, stage and roll back signed workflow packs from the server. | Ed25519 signatures, pinned keys |
| Butler server | Publish signed workflow packs and population priors; collect opt-in, privacy-protected aggregates; adapter kill switch. Never receives raw content. | Stateless API, offline training jobs |

## Profile engine

The engine starts from shared workflows learned across users and shrinks toward your own behaviour as evidence arrives. Every layer is cheap enough to run on the device; only layer 0 comes from the server.

1. **Layer 0, population prior (shared, signed).** A workflow pack holds the workflow templates (W1 to W3 at launch) and prior parameters: an action-transition prior and Beta(α, β) acceptance priors per workflow and context bucket. Packs are trained offline from opt-in aggregates protected by local differential privacy, then versioned and signed (pack v0 is hand-authored until the beta supplies enough data; see the roadmap).
2. **Layer 1, personal sequence model.** A variable-order Markov model (up to order 3, PPM-style back-off) over action tokens such as `ai.answer.copy` then `linear.issue.create`. Counts decay with a 14-day half-life so habits can change.
3. **Layer 2, contextual ranker.** A logistic model over about 50 features (site, intent label, last 3 actions, answer length, time of day, workflow state), updated online after every accept or dismiss. Exploration (Thompson sampling over the Beta posteriors) happens only in the alternatives list; the main chip always shows the best-scoring action, so learning never costs the user a bad first suggestion.
4. **Layer 3, slot filler.** Fast extraction rules fill the preview in under 20 ms once a candidate wins, so the preview is ready the moment the user presses Tab.

Layers 0 and 1 blend by shrinkage, so a new user gets the population's behaviour and an established user gets their own:

```latex
\hat{p}(a \mid h) = \frac{n_h \, p_{\text{user}}(a \mid h) + \kappa \, p_{\text{pop}}(a \mid h)}{n_h + \kappa}
```

Here n\_h is the decayed count of history h and κ (about 5 at launch) sets how many of your own observations outweigh the prior.

**Trust controller: when to show, and how often.** There is no fixed confidence cut-off. A small on-device controller sits after the ranker and balances helpfulness against trust using the user's own responses. It keeps two numbers per user and workflow:

- **Threshold τ**, the confidence a suggestion needs. After each shown suggestion, τ moves toward the level that gives the user a target acceptance rate of 40%. Accepts lower τ a little, so Butler gets bolder with users who say yes. Misses raise it, and an undo raises it most, because it means the suggestion cost the user effort (weights in the technical spec).
- **Spacing**, the minimum gap between unsolicited chips. It starts at 2 minutes, doubles after two misses in a row, halves after two accepts in a row, and stays between 30 seconds and 30 minutes.

Because the ranker's probabilities are calibrated, τ is meaningful: a user at τ = 0.6 only sees suggestions Butler expects them to accept 60% of the time. New users start from the pack's default τ (0.45), which the shared prior also learns.

**Per workflow, profile first.** τ and spacing are learned separately for each workflow. A workflow the user has not used yet starts from a blend of the pack default and the user's general tolerance for interruptions (the average of their other workflows), and the blend shifts fully to the workflow's own history after about 20 responses. **Discovery** is a separate, rarer channel: at most once a week Butler may introduce a widely used workflow the user has never tried, marked "new", and a decline retires it for that user.

**Matching on activity, not people.** The library grows from workflow shapes: graphs with all content and ids stripped (node kinds, plugin, action, edges, and a coarse timing bucket per edge). Opt-in devices report the shapes they run; a shape enters a signed pack only once at least 20 distinct devices have run it. Matching happens entirely on the device: library shapes are ranked by how well they fit the user's own activity (plugins authorised, triggers seen, workflows run) and offered through the discovery channel. No profile, profile vector or group id ever leaves the device.

**Timing drives the moment.** Exact gaps between steps stay on the device and decide when a chip appears, when the next chained step is offered, and when to stay silent because the user is already faster on their own. Only four coarse buckets (under 10 s, 10 to 60 s, 1 to 10 min, longer) travel with shared shapes.

## Workflow graph model

Every workflow is a small directed acyclic graph, like an n8n workflow, except Butler assembles it from behaviour instead of a user drawing it. Saved workflows, pack templates and on-the-fly chains all compile to the same graph, so one engine previews, runs and undoes them.

- **Nodes** are typed: `trigger`, `source` (the AI answer and its extracted fields), `action` (one plugin call), `summary` (async, off the critical path) and `join` (waits for its inputs).
- **Edges** are data dependencies only. An edge exists when a node needs another node's output (an issue id, a URL). No edge means the nodes may run at the same time. For learned workflows, Butler infers edges from **value provenance** on the device: a salted hash of each action's output is matched against later steps' inputs (Technical spec, ADR 0010). Until the evidence shows two steps are independent, they run in order.
- **Parallel only where it makes sense.** Independent branches run concurrently; dependent steps run in order. A summary branch runs alongside the ordered steps and joins at the end, so it never delays them.
- **Authorised plugins only.** A node can be placed only if its plugin and scope are already granted on this device; the ranker never proposes an unrunnable graph.

*[Diagram: Example graph · "file it, also GitHub, log it" · 5 nodes. See the live doc for the drawing.]*

When the user chains Linear, then GitHub, then the doc, the GitHub step waits for the Linear id, while the summary runs from the source at once; the doc append waits for both.

## Parallel action orchestration

The orchestrator runs the workflow graph in dependency order: a node starts as soon as all its inputs are ready, so independent branches overlap and dependent steps wait.

- **Examples.** W1 is source, then `linear.issue.create`, with an optional parallel `gdocs.append(issue link)` joined after it. W2 is the same graph with `github.issue.create`. W3 is `gdocs.append` in parallel with one `linear.issue.create` per task line. A voice or Shift+Tab chain adds nodes and edges to the same graph before it runs.
- **Summary nodes.** Extractive by default (headings and first sentences, under 20 ms). Where the browser offers an on-device model (for example Chrome's built-in Prompt API), a better summary is generated asynchronously; if it misses its 5 s budget the extractive one is used, so the join never stalls.
- **Isolation.** Each node has its own timeout (Linear and GitHub 5 s, Google Docs 8 s), retry with backoff, and status on the chip. At most 4 nodes run at once, 2 per plugin.
- **Idempotency.** Every write carries a key derived from the run id and node id, so a retry never creates two issues.
- **Partial failure.** A failed node blocks only its dependants; finished nodes are kept. The chip offers "retry failed" or "undo all", which undoes in reverse dependency order (archive the Linear issue, close the GitHub issue, delete the appended Doc range).
- **Nothing written before confirm.** The whole graph is shown in one preview; one keypress runs it.

## Interaction layer: keyboard and voice

Every response is one gesture, and every gesture is available by keyboard; voice maps onto the same small command set.

- **One command set.** run, skip, next alternative, pick alternative, chain another step, undo. Keyboard, voice and click all emit the same command event, so the trust controller and the orchestrator never care how the user answered.
- **Keyboard.** Keys are captured only while a chip is visible, so the page keeps its own shortcuts the rest of the time. A global shortcut opens a Butler palette to start or chain a workflow on demand.
- **Compounding.** "Chain" opens a short list of targets that fit the current answer (ranked by the same engine); each pick adds a parallel target to the same run, still one preview and one undo. Chains that repeat are mined into saved workflows.
- **Voice.** Push-to-talk only, never always-listening. A small keyword-spotting model (a few MB, in an offscreen document) recognises the fixed commands on the device. The browser's built-in speech recognition is not used, because in Chrome it can send audio to a server.
- **Guides.** Key hints sit on the chip and fade after 5 uses; a one-page guide lists every key and phrase.

## Plugin model

Every plugin implements the same four-part contract, so adding Notion or Slack later is an adapter, not an engine change.

| Part | What it does |
| --- | --- |
| `observe` | Emits schema events from the site (content script) or API webhooks. |
| `act` | Typed actions with a preview, an idempotency key and an inverse for undo. |
| `health` | Self-test of selectors or API scopes; a failing check disables the plugin quietly and reports a counter. |
| `manifest` | Permissions, OAuth scopes, event and action types, version. |

| Plugin | Observe | Act | Auth |
| --- | --- | --- | --- |
| ChatGPT | Page DOM (answer done, copy, select) | None: read only | None needed |
| Claude | Same as ChatGPT | None: read only | None needed |
| Linear | Page DOM plus API reads | GraphQL API: create issue, comment, label | OAuth, `write` scope |
| GitHub | Page DOM plus API reads | REST: create issue, comment | GitHub App, issues scope |
| Google Docs/Drive | Doc open events | Docs API: append; Drive API: pick or create a doc | OAuth, `drive.file` scope only |

Reading the AI sites, never writing to them, is the most important reliability choice: it removes automated prompting (fragile and a terms-of-service risk), needs no API keys, and means a broken selector only silences suggestions. Every write goes through an official, versioned API with idempotency and undo.

## Path to OS level

The move to OS level replaces only the capture layer; the engine, profile format and packs stay the same.

1. **Native host.** A small Rust binary talks to the extension over Native Messaging and shares the profile store. It brings desktop apps (Linear and ChatGPT desktop, Slack) into the same event schema.
2. **OS capture.** macOS Accessibility API and Windows UI Automation adapters emit the same typed events. No screen recording and no keylogging.
3. **Local inference upgrade.** An optional on-device language model (Core ML or DirectML) can refine previews, and the ranker can grow (for example a small transformer over action sequences) once the latency budget has room.

The constraint to design for now: keep the event schema app-agnostic (`app`, `surface`, `verb`, `object`), never DOM-specific, so OS adapters slot in without retraining.

## Key decisions

| Decision | Chosen | Rejected | Why |
| --- | --- | --- | --- |
| Cold start | Shared workflows learned across users with privacy protection, adapted on device | Wait until a pattern repeats N times | Day-one value; the prior fades as personal data grows |
| Trust in shared workflows | Versioned, signed packs; staged rollout; on-device rollback | Server pushes live parameters | One bad aggregate batch cannot reach every user at once |
| Where inference runs | All ranking on device | Cloud ranker | Latency and privacy; the server never needs content |
| Ranker family | Back-off Markov plus online logistic ranker | Transformer on day one | Under 1 MB, explainable, trains from a handful of events |
| AI plugins | Read only; all writes through official APIs | Automate prompts in the user's tab | Reading is robust; typing into AI sites is fragile and a terms risk |
| Text features | Hashed character n-grams, linear classifier | Neural encoder on WebGPU | 2 MB, under 3 ms, works in any language, no GPU variance |
| Preview filling | Extraction rules | Generative model | Under 20 ms and deterministic; the AI answer is already well written |
| Exploration | Alternatives list only | In the main chip | The first suggestion is always the best guess |
| Engine language | Rust compiled to WASM | TypeScript | One core for browser and OS level; predictable latency |

**Pack trust chain.** An offline signing key (held in hardware, two-person rule) signs each pack's manifest: version, content hash, minimum client version, rollout cohort and expiry. The client pins the public keys, refuses unsigned, expired or older packs, and keeps the last two good packs for instant rollback. New packs reach 1%, 10%, 50% and then 100% of devices, halting automatically if undo or dismiss rates rise (thresholds in the technical spec). Packs can only add or re-weight templates and priors; they can never add a new action type or permission, which caps the damage of a bad pack.

## Open question

The population prior learns from accepts, and accepts are caused by what the prior suggested. How do we stop this feedback loop from collapsing everyone onto the same few workflows (the filter bubble of recommenders)? Logged propensities with inverse-propensity weighting in the aggregates is the textbook answer, but it costs privacy budget on every report.
