# Contributing

Two founders and their Claude Code agents work in this repo. Humans decide, merge, sign packs and talk to users; agents draft.

## Where things live

| Tool | Holds |
| --- | --- |
| This repo | Code, plans (`plans/`), decisions (`docs/decisions/`) |
| Linear (team "Butler", key `BUT`) | All work: issues, cycles that follow the roadmap milestones |
| Google Drive | Research, interviews, pricing, decks, exports. The repo links to Drive for evidence, never the other way round |

## Branches and PRs

- One Linear issue per branch, named `BUT-<number>-<short-slug>`, for example `BUT-42-chip-timing`. The Linear GitHub integration links it, and merging the PR closes the issue.
- Fill in the PR template, including the Linear id.
- Paths in `.github/CODEOWNERS` (telemetry, packs, tokens, content scripts, release build) need both founders' review.
- `main` is protected: CI must pass (lint, unit tests, release build, headless e2e).

## Agents

- Agents pick up only issues labelled `agent-ok`. An issue gets that label when it has a clear acceptance test and touches no signing keys, credentials or user data.
- Agents open PRs; they never merge, sign a pack, or change pricing.
- Every agent PR states its Linear id and what it did not test.

## Labels

| Label | Meaning |
| --- | --- |
| `Product` | Head of Product owns the outcome |
| `R&D` | Head of R&D owns the outcome |
| `agent-ok` | Safe for a Claude Code agent to draft |
| `privacy` | Touches what is stored or what may leave the device |

## Weekly rhythm

- **Monday, 30 min:** plan the cycle in Linear; tag `agent-ok` issues.
- **Daily:** agents work from `agent-ok` issues; humans review.
- **Friday:** demo, merge, and add an ADR for anything decided.

## Decisions

Add an ADR in `docs/decisions/` (copy `0000-template.md`) for any choice that would be expensive to reverse. Number them in order; never rewrite an accepted ADR, supersede it.

## Dogfooding

Both founders run the extension with **Team dogfood export** on (Settings). See `demos/dogfood/README.md` for turning exports into the first workflow pack.

## Local commands

```sh
npm --prefix apps/extension ci
npm run lint
npm test          # extension unit tests + pack builder tests
npm run e2e       # headless Chromium, fake sites, mocked APIs
npm run demo:dogfood
npm run build     # release build in apps/extension/dist/, test hook stripped
```
