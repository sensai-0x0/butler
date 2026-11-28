# Butler MVP: Technical spec

Nov 28, 2026 · @Sunyata

## Event schema

Every observation is a typed event that holds no free text; anything outside this schema is dropped at the event bus.

```typescript
interface ButlerEvent {
  v: 1;                       // schema version
  id: string;                 // ULID
  ts: number;                 // ms, device clock
  app: 'chatgpt' | 'claude' | 'linear' | 'github' | 'gdocs';
  surface: string;            // e.g. 'chat.answer', 'issue.form'
  verb: 'view' | 'type' | 'send' | 'select' | 'copy' | 'paste' | 'create' | 'shown' | 'chain' | 'accept' | 'dismiss' | 'ignore' | 'edit' | 'undo';
  object?: string;            // e.g. 'answer', 'issue', 'doc'
  input?: 'key' | 'voice' | 'click';  // how the user responded
  session: string;            // tab session, rotates every 30 min idle
  features: {
    intent?: 'task' | 'bug' | 'spec' | 'summary' | 'question' | 'code' | 'other';
    lenBucket?: 0 | 1 | 2 | 3 | 4;   // log2 buckets of characters
    entityHash?: string[];      // salted hashes of project or team names
    embedSketch?: Uint8Array;   // 64-bit SimHash of the text embedding
  };
}
```

**Never collected**: keystrokes, raw prompt or answer text after feature extraction, screenshots, page URLs beyond the app and surface, data from any site that is not connected, passwords and form fields marked sensitive.

Text is read in memory for at most one extraction pass (under 5 ms), then released. The salt for `entityHash` is per device and never leaves it.

## Workflow graph schema

Every workflow, from a pack, a saved chain or an on-the-fly chain, is one graph in this format; the orchestrator validates it before preview.

```typescript
interface WorkflowGraph {
  id: string;               // 'W1' for pack templates, ULID for user graphs
  version: number;
  origin: 'pack' | 'library' | 'user' | 'chain';
  trigger: { app: string; surface: string; verb: string; intent?: string[] };
  nodes: GraphNode[];
  edges: { from: string; to: string; port: string; gap?: '<10s' | '10-60s' | '1-10m' | '>10m' }[];  // data dependencies only
}

interface GraphNode {
  id: string;
  kind: 'source' | 'action' | 'summary' | 'join';
  plugin?: 'linear' | 'github' | 'gdocs';     // action nodes only
  action?: string;                            // e.g. 'issue.create', 'doc.append'
  inputs: Record<string, string>;             // port -> 'source.title' or 'n2.issueUrl'
  mode?: 'sync' | 'async';                    // summary nodes are async
  timeoutMs: number;
  undo: 'archive' | 'close' | 'deleteRange' | 'none';
}
```

**Validation rules**

1. Acyclic, at most 8 nodes and depth 4.
2. Every action uses a plugin and scope already granted on this device (next section); otherwise the graph is never suggested.
3. Edges exist only where an input port reads another node's output; the scheduler derives parallelism from the edges and never adds it.
4. Async summary nodes may feed only `join` or final nodes, so they can never block an ordered step.
5. A pack or library graph may use only action types the installed client already knows.

**Data provenance (decided: before M1, ADR 0010).** Rule 3 needs evidence of data flow, so Butler records it on the device:

- When an action succeeds, its outputs (issue key and URL, `owner/repo#n`, Doc id) are normalised and hashed with the device salt, then kept in a session-only table for 30 minutes (at most 200 entries).
- When a later step is about to consume input (its slots in a Butler run; in the MVP also a paste or edit that a plugin's `observe` reports), its identifiers are hashed the same way. A match is a **data edge** from the producer to the consumer.
- The profile keeps only counts per typed node pair, for example `linear.issue.create>gdocs.doc.append: { seen, linked }`. It never keeps values or hashes.
- A learned (mined or saved) workflow puts an edge between two steps unless the evidence says they are independent: two or more links mean **depends**, and 5 or more runs with a link share under 30% mean **independent**. With less evidence than that, the steps run in order, which is the more reliable option. User chains built from one answer read only the source, so they stay parallel.
- Shapes for the library keep only the resulting edge (node to node, with its port), never values. Exact matching misses retyped values, so edges can be missed but are rarely invented.

**Scheduling.** Topological order with a ready queue; a node runs when all its inputs resolve. Concurrency: 4 nodes per run, 2 per plugin. The preview shows the graph as ordered steps with parallel branches side by side.

## Plugin authorisation scopes

A graph is runnable only inside the scopes the user granted; scopes are requested once, at connect time, and shown on the profile page.

| Plugin | Scope requested | Lets Butler | Never |
| --- | --- | --- | --- |
| ChatGPT, Claude | Host permission for the site | Read answers, copies and selections | Type, send or read other tabs |
| Linear | OAuth `read`, `write` (issues, comments) | Create issues and comments, read teams and labels | Delete, change workspace settings |
| GitHub | GitHub App: Issues read and write, Metadata read, on repos the user picks | Create issues and comments | Read code, push, touch other repos |
| Google Docs/Drive | `drive.file` | Append to docs the user picked or Butler created | See any other file |

Revoking a scope instantly removes every graph that uses it from suggestion, including pack and library graphs.

## Telemetry and privacy

The server learns shared workflows only from opt-in reports that are randomised on the device with local differential privacy; it can estimate population counts but cannot learn any one user's sequence.

| Data | Stays on device | Leaves the device |
| --- | --- | --- |
| Events, features, embeddings sketches | Yes, encrypted | Never |
| Personal sequence counts and ranker weights | Yes | Never |
| Action n-grams over a fixed vocabulary of about 200 tokens (for example `ai.answer.copy > linear.issue.create`) | Yes | Opt-in, as a Count-Mean Sketch with local DP |
| Outcome per pack template and context bucket (shown, accepted, undone) | Yes | Opt-in, by randomised response |
| Adapter health counters (selector failures per site) | Yes | Yes, no user id, needed for the kill switch |
| Accepted action payloads | Only in the undo log, 7 days | Sent only to the target plugin, never to Butler |

**Privacy budget.** ε = 1 per report, at most 2 reports a day, and a hard cap of ε = 8 per user per rolling 7 days, enforced by the client. Reports carry no user id, and are batched and sent through an anonymising relay (OHTTP) so the server cannot link them by IP.

**Publication threshold.** A sequence enters a workflow pack only if its estimated count clears the noise floor with at least 1,000 contributing devices. Rare, possibly identifying sequences never ship. Workflow shapes follow a lighter rule, described under similar-activity expansion below.

**Opt-out.** With telemetry off, Butler still works fully from the latest pack and local learning; the user simply does not contribute.

**Similar-activity expansion.** Butler matches workflow shapes, never people.

1. **Shape.** A graph with all content and ids removed: node kinds, plugin, action, edges and one coarse timing bucket per edge (under 10 s, 10 to 60 s, 1 to 10 min, longer), hashed canonically (for example `source > linear.issue.create > github.issue.create` with `summary > gdocs.append`).
2. **Report.** Opt-in devices send the hashes of shapes they ran through the OHTTP relay, with a random token that rotates every pack cycle, so reports cannot be linked to a person or across cycles.
3. **Minimum contributors.** The aggregation job counts distinct tokens per shape, adds Laplace noise (ε = 1) to each count, and ships a shape only if the noisy count is 20 or more. One threshold check, no extra machinery. It does not apply to the hand-written pack v0.
4. **Match on the device.** Library shapes are scored by overlap with the user's own activity (authorised plugins, triggers seen, workflows run) and offered through the discovery channel. No profile vector or group id is ever computed for the server.

Why 20 and not the 1,000 used for behaviour statistics: a shape carries no content, so a small k plus noise is enough, and it lets the beta's 300 to 500 users grow the library.

**Timing.** Timing is part of the workflow, because a suggestion at the wrong moment is a bad suggestion.

- **On the device, exact.** For each workflow and step, Butler keeps a decayed distribution of the gap between the trigger and the user's own next step (median and 80th percentile). It uses this to show the chip at the user's usual moment (for example, as the answer finishes streaming for someone who acts at once, or on the copy for someone who reads first), to offer the next chained step when it is usually due, and to stay silent when the user normally acts faster than a suggestion could help (median gap under 2 s).
- **Shared, coarse.** Shapes carry only the four buckets above, never exact times, and the 20-contributor minimum applies to the shape including its buckets. A new user's timing starts from the bucket of the matching library shape and moves to their own after about 10 runs.

## Workflow packs

A workflow pack is the only thing the server can push into the engine, so it is versioned, signed by two of three offline keys, rolled out in stages, and reversible on every device within one check-in.

```json
{
  "pack": "butler.core",
  "version": "2026.12.1",
  "minClient": "0.4.0",
  "expires": "2027-01-15T00:00:00Z",
  "cohort": { "stage": 2, "percent": 10 },
  "contentSha256": "…",
  "templates": ["W1", "W2", "W3"],
  "priors": { "transition": "…", "acceptBeta": "…" },
  "revokes": ["2026.11.3"],
  "signatures": [{ "kid": "k1", "sig": "…" }, { "kid": "k3", "sig": "…" }]
}
```

**Verification on the device** (all must pass, or the pack is ignored and the current one stays):

1. At least 2 valid Ed25519 signatures from the pinned key set over the canonical manifest.
2. `contentSha256` matches the downloaded body.
3. `version` is newer than the installed pack and not on the revocation list (no downgrade or replay).
4. Not expired, and `minClient` is met.
5. Schema check: templates use only action types and permissions the installed client already has. A pack can add or re-weight templates and priors; it can never add an action type, a site or a permission.
6. The device's stable rollout bucket (a local random number, never sent) falls inside `cohort.percent`.

**Staged rollout.** 1% for 24 h, then 10%, 50% and 100%, each with a 24 h soak. Each stage advances only if the opt-in aggregates show undo rate under 1.5× and dismiss rate under 1.3× the previous pack's; otherwise the rollout halts automatically.

**Rollback.** The client keeps the last two good packs. A newer signed pack can list bad versions in `revokes`, and clients switch back on their next check-in (every 6 h). Personal layers are kept separate from the pack, so a rollback never erases what the user taught Butler.

**Key management.** Signing keys live in hardware security modules, offline, with a two-person rule. A root key held in cold storage can rotate signing keys through a signed key-set update shipped with the extension.

## Latency budget

Trigger to visible chip must be 50 ms or less at p95 on a 2021 mid-range laptop; everything slower runs off this path.

| Stage | p95 budget | How |
| --- | --- | --- |
| DOM change to typed event | 5 ms | MutationObserver on known nodes only |
| Feature extraction | 3 ms | Linear classifier over hashed character n-grams, run when the AI answer finishes streaming |
| Candidates, ranking and trust check | 5 ms | WASM ranker in the page's content script, warm, reading a profile snapshot |
| Render chip | 8 ms | One frame, Shadow DOM, no layout of the host page |
| Headroom | 29 ms | Slow devices, GC pauses |
| Slot extraction for preview (after accept) | 20 ms | Rules only, no generative model |
| Action dispatch (off path) | Network bound | Parallel API calls, status on the chip |

**Critical detail.** An MV3 service worker is shut down after about 30 s idle, and waking it costs 100 ms or more. So the ranker runs in the content script of the active tab with a read-only profile snapshot; the service worker handles only writes and actions.

**Resource caps.** 30 MB memory total (intent classifier about 2 MB), plus 5 MB while voice is on, under 1% CPU at idle, pattern mining only when `chrome.idle` reports idle and the device is on power.

## When Butler may suggest

Because the shared pack supplies a prior, pack workflows can be suggested from the first session; workflows Butler discovers only in your own data need local evidence first.

| Case | Needs before suggesting | Confidence gate |
| --- | --- | --- |
| Pack workflow (W1 to W3), new user | Plugins for both ends connected; trigger seen once | Calibrated P(accept) at or above the pack default τ = 0.45 |
| Pack workflow, established user | As above | The user's own τ for that workflow, learned from responses (0.3 to 0.9) |
| Slot values (team, repo, labels, doc) | 1 past choice for that context, else the user picks in preview | Prefilled only at 0.7 or more |
| New personal workflow (mined) | Same sequence 3 or more times in 7 days, across 2 or more days | Offered once as "save this workflow?", never auto-suggested before saved |

**Trust controller.** Every shown suggestion ends in one response, and each response moves that user's threshold τ for that workflow by η = 0.05 times its signal, clipped to 0.3 to 0.9. An undo is the strongest negative because the suggestion cost the user effort.

| Response | How it is detected | Signal on τ |
| --- | --- | --- |
| Accept | Tab or click, action runs | −0.6 (bolder) |
| Ignore | Chip visible 8 s with no interaction, or the user types past it | +0.2 |
| Dismiss | Esc or close | +0.4 |
| Heavy edit | More than half the preview fields changed before running | +0.6 |
| Undo | Undo within 5 minutes of running | +1.0 |

With only dismissals as misses, τ settles where about 40% of shown suggestions are accepted; users who undo settle higher (about 62%), users who mostly ignore settle lower (25%). The controller runs on the device; only the per-workflow default τ is learned across users, through the same private aggregates as the pack.

**Spacing.** The minimum gap between unsolicited chips per tab starts at 2 minutes, doubles after two misses in a row, halves after two accepts in a row, and stays between 30 seconds and 30 minutes. Four dismissals in a row, or two undos in 7 days, pause that workflow for 7 days and the profile page offers to turn it back on. Snooze and per-site off always take effect immediately.

**Per-workflow learning and discovery.** Each workflow keeps its own τ and spacing. A new workflow starts at 0.5 × pack default + 0.5 × the user's mean τ across their other workflows, and moves to its own history as responses arrive (fully after about 20). Discovery of a common workflow the user has never used is limited to one per week, needs a pack prior of 0.6 or more, and one decline retires it.

## Keyboard and voice

Keyboard, voice and click all produce the same six commands, logged with `input` so explicit answers can be weighted and measured.

| Command | Keyboard (while the chip is visible) | Voice (push-to-talk) |
| --- | --- | --- |
| Run | Tab to preview, Tab again to run (one Tab after 20 runs with no undo) | "run" or "yes" |
| Skip | Esc | "skip" or "no" |
| Next alternative | Alt+Down | "next" |
| Pick alternative | Alt+1 to Alt+3 | "one", "two", "three" |
| Chain another target | Shift+Tab, then pick | "also" plus a target, for example "also GitHub" |
| Undo the last run | Alt+Z (within 5 minutes) | "undo" |
| Open Butler palette (any time) | Alt+B, remappable | Hold Alt+V and say a workflow name |

- Keys are captured only while a chip is visible and the focus is not inside a code block; otherwise they pass through to the page. On macOS, Alt is Option.
- Voice is off by default and needs a one-time microphone grant. Push-to-talk is hold Alt+V. A keyword-spotting model of 5 MB or less runs in an offscreen document; audio is held in memory for at most 3 seconds and is never stored or sent.
- Voice budget: end of speech to command applied in 150 ms or less at p95. Recognition confidence below 0.8 shows "Did you mean run?" instead of acting.
- Command words ship per language in the signed pack; English first.
- Key hints show on the chip until the user has used each one 5 times; the full guide is one keystroke away (Alt+/).

## Plugin interface

Each plugin is a versioned module with a manifest and four functions; the engine never calls a site or API directly.

```typescript
interface ButlerPlugin {
  manifest: {
    id: 'chatgpt' | 'claude' | 'linear' | 'github' | 'gdocs';
    version: string;
    hostPermissions: string[];      // requested at connect time only
    oauthScopes?: string[];         // e.g. Linear 'write', Drive 'drive.file'
    events: string[];               // surfaces and verbs it can emit
    actions: ActionType[];
  };
  observe(emit: (e: ButlerEvent) => void): Unsubscribe;
  preview(a: ActionRequest): Promise<Preview>;          // no side effects
  act(a: ActionRequest, key: IdempotencyKey): Promise<ActionResult>;
  undo?(r: ActionResult): Promise<void>;
  health(): Promise<{ ok: boolean; failing?: string[] }>;
}
```

- **Selectors** for ChatGPT and Claude ship as signed adapter config, separate from packs, so a UI change can be patched without a store release. A failing `health()` disables observe and act for that site and shows "Butler paused on this site".
- **Tokens** for Linear, GitHub and Google are stored with `chrome.storage.session` plus refresh tokens encrypted at rest; scopes are the minimum listed.
- **Parallel streams** are capped at 4 concurrent actions per run and 2 per plugin, to stay inside API rate limits (confirm each provider's current limits before beta).

## Profile storage, view and delete

The profile is three encrypted IndexedDB stores the user can see, edit, export and wipe from one page.

| Store | Contents | Retention |
| --- | --- | --- |
| `events` | Typed events (no text) | 30 days rolling |
| `profile` | Decayed sequence counts, ranker weights, per-workflow thresholds, saved workflows, mutes | Until deleted |
| `actions` | Accepted action log with undo handles | 7 days |
| `packs` | Current and two previous signed packs | Replaced on update |

**Profile page** shows, in plain words: your top workflows and how often each was accepted, why each is suggested (pack prior versus your own history, as a share), connected plugins and their scopes, the telemetry budget used this week, and each workflow's current suggestion threshold and spacing, with a reset.

**Controls**

- Edit: rename, pause or delete any workflow; reset one workflow to the pack default.
- Export: one JSON file of all four stores, readable without Butler.
- Delete: wipes all stores, revokes OAuth tokens and rotates the device salt. Completes in under 1 s, with no server round trip, because there is nothing on the server to delete.
- Encryption key is a non-extractable WebCrypto key; uninstalling the extension destroys it.

## Open question

Local DP at ε = 1 per report needs on the order of 10,000 or more active contributors before rare-but-useful n-grams rise above the noise, which a beta will not have. Do we accept a weaker prior in the beta, or move to shuffle-model DP or secure aggregation (central-DP accuracy with no trusted server), which adds a non-colluding relay and protocol complexity to the MVP?
