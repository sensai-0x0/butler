# Dogfood demo

The founders are Butler's first users: their own **Team dogfood export** files become the hand-written pack v0 (ADR 0008). This folder shows the whole loop on **synthetic** data, so it runs in CI and needs no real exports or keys.

```sh
npm run demo:dogfood
```

1. `exports/`: two synthetic team exports (Product: Claude → Linear and Docs; R&D: ChatGPT → GitHub, often chained with Linear), generated through the extension's own `teamlog.js` so the format cannot drift.
2. `example-pack/`: the unsigned draft pack (`manifest.json`, `body.json`) and its `REVIEW.md` checklist, built by `packages/packs`.
3. The script then signs the pack in memory with throwaway 2-of-3 keys and runs the device-side verifier, including a tampered-manifest check. Nothing signed is written.

## Doing it for real

1. Both founders: extension Settings → **Team dogfood export** on; use Butler for a week or two; **See exactly what is exported**; **Export to a file** into `exports/` at the repo root (git-ignored).
2. `npm run pack:build -- --version 2026.12.0 --out packs-out/2026.12.0 exports/*.json`
3. Work through `packs-out/2026.12.0/REVIEW.md` together, then sign with your offline keys (`packages/packs/README.md`).
