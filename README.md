# Butler

A low-latency assistant that suggests your next step after an AI answer and runs it with one key: **Answer to Linear issue**, **Answer to GitHub issue**, **Chat to Google Doc**. It learns on the device only, and sees only what you give it.

Status: proof-of-concept Chrome extension, moving to the MVP. See `docs/notes-for-mvp.md` for what is proven, what is faked and what is next.

## Layout

| Path | What |
| --- | --- |
| `extension/` | Chrome MV3 extension (POC). Load unpacked; see `extension/README.md` |
| `tools/pack/` | Builds, signs and verifies workflow packs; pack v0 comes from team dogfood |
| `packs/` | Pack drafts and, later, signed packs |
| `docs/` | PRD, architecture, spec, roadmaps, UX, team plan, MVP notes |
| `docs/decisions/` | Architecture decision records |
| `linear/` | Linear import file for the MVP roadmap |

## Quick start

```sh
npm --prefix extension ci
npm run lint && npm test     # unit tests: extension + pack tools
npm run e2e                  # headless Chromium with fake sites and mocked APIs
npm run build                # release build, test hook stripped
```

## Privacy in one paragraph

No answer text is stored. Exact timing stays on the device. Tokens are encrypted in the extension's own storage. The only thing that can leave the device today is a **Team dogfood export** file that the user turns on, inspects and saves themselves. It holds workflow shapes and counts from a closed vocabulary, nothing else.

See `CONTRIBUTING.md` for branches (`BUT-123-slug`), labels (`agent-ok`) and review rules.
