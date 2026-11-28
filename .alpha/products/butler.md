# Butler: product profile

Nov 28, 2026 · for comparison with EAssistant · sources: `docs/01` to `docs/07`, `docs/decisions/`

## One line

Reactive workflow capture and execution: Butler watches the tools you connect, recognises the glue work you repeat (AI answer into Linear, GitHub or a Doc), and offers the next step as one keystroke. It assembles n8n-style graphs from behaviour instead of asking anyone to draw them.

## Positioning

- **Mode: reactive.** A trigger happens (you copy or select an AI answer), Butler predicts the next action within 50 ms and waits for an explicit accept. It never acts before the user has started the work.
- **Analogy: next-track, not Discover Weekly.** A session-based next-item recommender with a strong prior (signed packs) and fast per-user adaptation.
- **Category:** personal productivity extension for AI-heavy builders. Self-serve, bottom-up, single user.

## Buyer and user

The same person. Engineers and PMs doing 20+ AI prompts a day, plus operators who turn chats into docs. No procurement, no admin, no second party. Pricing hypothesis: Free (3 workflows) and Pro at $10 to $15 per user per month, testing $12; Team only after first revenue.

## Data model and privacy

| Property | Butler |
| --- | --- |
| Parties | One: the user |
| Where data lives | Encrypted IndexedDB on the device; uninstall destroys the key |
| What is kept | Derived features only (hashes, intent labels, lengths, action tokens). Prompt and answer text stay in memory, never in the profile |
| What leaves the device | Accepted actions (straight to the plugin's API) and opt-in local-DP aggregates (ε = 1 per report, cap 8 a week, via OHTTP) |
| What comes down | Signed workflow packs only (2-of-3 Ed25519, staged 1/10/50/100%, rollback to last two good packs). Packs can re-weight, never add an action or permission |
| Library growth | Anonymised workflow shapes; a shape ships only when a noisy count of 20+ distinct contributors runs it; timing travels only as 4 coarse buckets |

The promise is strong and simple: **the server never sees content and never sees a profile.** That simplicity is the product's main trust asset.

## Architecture in brief

- **Rust/WASM core**, same code for the extension now and a native host at OS level later.
- **Profile engine:** pack prior (layer 0) blended by shrinkage (κ ≈ 5) with a variable-order Markov model over action tokens (layer 1, 14-day half-life), a ~50-feature online logistic ranker (layer 2) and rules-only slot filling (layer 3, under 20 ms).
- **Trust controller:** per-user, per-workflow threshold τ (default 0.45, range 0.3 to 0.9) plus adaptive spacing (30 s to 30 min). Undo weighs most (+1.0), accept pulls τ down (−0.6). Profile dominates after about 20 responses.
- **Workflow graph:** DAG of trigger, source, action, summary and join nodes. Parallel only where independent; ordered steps run in order with an async summary alongside.
- **Plugins:** four-part contract (`observe`, `act`, `health`, `manifest`). AI sites read-only; all writes through official APIs with idempotency keys and inverses for undo.

## Latency

50 ms p95 trigger-to-chip on a 2021 mid-range laptop: 5 ms event, 3 ms features, 5 ms rank and trust check, 8 ms render, 29 ms headroom. The ranker lives in the content script because waking the MV3 service worker costs 100 ms or more. No generative model sits on any user-facing path.

## Trust and autonomy

One level: **suggest, preview, act on explicit accept.** No autonomous actions in the MVP. Express run (single Tab) unlocks after 20 clean runs, which is the only step up the autonomy ladder Butler takes.

## Go-to-market

Founder-led: 5 design partners, AI-builder communities, then Linear and GitHub directories and a Product Hunt launch. First paying user expected about week 30 of 32. Upgrade moments are the third chain, the first saved workflow and the first voice command.

## Risks and moats

| Risk | Severity | Note |
| --- | --- | --- |
| AI vendors ship native connectors (Claude and ChatGPT already connect to Linear, GitHub and Drive) | High | Butler's wedge is cross-tool timing and one-key execution, not the connector itself. If the AI app writes the issue directly from the chat, the copy trigger disappears |
| Site fragility on ChatGPT and Claude DOM | Medium | Read-only adapters fail silent, with a kill switch |
| Low willingness to pay for 30 s savings | Medium | $12 needs about 25 accepted actions a month at the PRD's targets to feel obvious |
| Shape library network effect is slow | Medium | 20-contributor floor means the library moat only forms after thousands of active users |

**Moats, honestly ranked:** (1) the privacy architecture, which is hard for a cloud incumbent to copy without giving up their data model; (2) the per-user timing and trust calibration, which compounds with use; (3) the shape library, real but late.

## Critical insight

Butler's defensibility depends on staying in the gap between tools. Every native integration the AI vendors add shrinks that gap. The durable asset is not the three workflows but the **engine**: an on-device, calibrated, trust-controlled graph executor that can be pointed at any surface. That is exactly the asset EAssistant needs.

## Advanced question

If Claude or ChatGPT begins writing Linear issues natively from the chat, does Butler's trigger model survive by moving from "copy event" to "intent detected in a streamed answer", and can a 3 ms hashed n-gram classifier be calibrated well enough on streaming partial text to keep the 35% acceptance target without breaking the 50 ms budget?
