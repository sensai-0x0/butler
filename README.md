# Butler

A low-latency assistant that suggests your next step after an AI answer and runs it with one key: **Answer to Linear issue**, **Answer to GitHub issue**, **Chat to Google Doc**. It learns on the device only and sees only what you give it.

Status: proof-of-concept Chrome extension, moving to the MVP. `plans/notes-for-mvp.md` says what is proven, what is faked and what is next.

## Map

| Path | What | Runs in |
| --- | --- | --- |
| `apps/extension/` | Chrome MV3 extension (POC): adapters, chip UI, on-device profile engine (`lib/core.js`), opt-in team export (`lib/teamlog.js`) | Browser |
| `packages/packs/` | Workflow pack builder, 2-of-3 Ed25519 signer, device-side verifier | Node |
| `demos/dogfood/` | The dogfood loop on synthetic data: team exports → draft pack → signed and verified | Node, CI |
| `plans/` | PRD, architecture, technical spec, roadmaps, UX, team plan, MVP notes, Linear import | — |
| `docs/decisions/` | Architecture decision records (ADRs) | — |
| `.github/` | CI, CODEOWNERS (privacy paths need both founders), PR template | GitHub |
| `CLAUDE.md` | Rules for Claude Code agents working in this repo | — |

Why the engine lives inside the extension for now: the POC has no build step, and Chrome can only load files inside the extension folder. When the Rust/WASM engine lands (roadmap M0), it becomes `packages/engine/` and the extension consumes its build output. Offline evals (`evals/`) arrive with the first replay harness, not before.

## Quick start

```sh
npm --prefix apps/extension ci
npm run lint && npm test     # extension + pack unit tests
npm run e2e                  # headless Chromium, fake sites, mocked APIs
npm run demo:dogfood         # synthetic exports -> pack -> sign -> verify
npm run build                # release build, test hook stripped
```

## Privacy in one paragraph

No answer text is stored. Exact timing stays on the device. Tokens are encrypted in the extension's own storage. The only thing that can leave the device today is a **Team dogfood export** file that the user turns on, inspects and saves themselves: workflow shapes and counts from a closed vocabulary, nothing else. Real exports and signing keys are git-ignored and must never be committed (this repo is public).

See `CONTRIBUTING.md` for branches (`BUT-123-slug`), labels (`agent-ok`) and review rules.
