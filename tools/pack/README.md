# Pack v0 from dogfood

Turns the founders' **Team dogfood export** files into the first workflow pack (`butler.core`), in the technical spec's format.

## 1. Collect exports (each founder)

1. Extension Settings → **Team dogfood export** → turn on. Use Butler normally for a week or two.
2. **See exactly what is exported** to check the file, then **Export to a file**.
3. Put the files in a local `exports/` folder. It is git-ignored: real exports never enter the repo.

The export holds only: a random contributor id, ISO weeks, workflow shapes (site, trigger verb, plugin actions, edges, one coarse gap bucket) with an outcome, and response counts per workflow. The builder rejects any file with a field outside that vocabulary.

## 2. Build a draft

```sh
node tools/pack/build-pack.js --version 2026.12.0 --out packs/drafts/2026.12.0 exports/*.json
```

Writes `manifest.json` (unsigned), `body.json` and `REVIEW.md`. Try it with the synthetic fixtures in `test/fixtures/`.

Rules: W1–W3 always ship, with trigger and timing from the dogfood. A chain ships only with 3+ runs, undo rate ≤ 20%, fail rate ≤ 50% (`--min-runs`, `--max-undo-rate`). Accept priors are capped at 20 pseudo-counts. The 20-contributor minimum does not apply to pack v0, but single-contributor chains are flagged.

## 3. Review and sign (both signers)

Work through `REVIEW.md`. Then, with keys kept offline:

```sh
node tools/pack/sign.js keygen k1 ~/butler-keys        # once per signer; never commit *.pem
node tools/pack/sign.js sign k1 ~/butler-keys/k1.key.pem packs/drafts/2026.12.0
node tools/pack/sign.js verify packs/drafts/2026.12.0 k1=k1.pub.pem k2=k2.pub.pem k3=k3.pub.pem
```

`verify` runs the device checks 1–5 from the spec (2 valid pinned signatures, content hash, no downgrade or replay, revocation, expiry, `minClient`, known action types only). Check 6 (rollout bucket) stays on the device.

Not built yet: the client-side pack loader. The extension still uses the built-in pack in `extension/lib/core.js` (Linear issue BUT "Signed pack loader in the extension").
