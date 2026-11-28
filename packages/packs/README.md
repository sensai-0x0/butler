# packages/packs

Workflow pack schema, builder, signer and verifier (Node, no dependencies). Pack v0 is built from team dogfood.

Turns the founders' **Team dogfood export** files into the first workflow pack (`butler.core`), in the technical spec's format.

## 1. Collect exports (each founder)

1. Extension Settings → **Team dogfood export** → turn on. Use Butler normally for a week or two.
2. **See exactly what is exported** to check the file, then **Export to a file**.
3. Put the files in a local `exports/` folder at the repo root. It is git-ignored, as is `packs-out/`: real exports never enter the repo.

The export holds only: a random contributor id, ISO weeks, workflow shapes (site, trigger verb, plugin actions, edges, one coarse gap bucket) with an outcome, and response counts per workflow. The builder rejects any file with a field outside that vocabulary.

## 2. Build a draft

```sh
npm run pack:build -- --version 2026.12.0 --out packs-out/2026.12.0 exports/*.json
```

Writes `manifest.json` (unsigned), `body.json` and `REVIEW.md`. To see the whole loop on synthetic data, run `npm run demo:dogfood` (see `demos/dogfood/`).

Rules: exactly W1–W3 ship, with trigger and timing from their single-step dogfood runs. Accept priors are capped at 20 pseudo-counts. Chains are composed by the user on the keyboard and are not mined into templates; the 20-contributor minimum does not apply to pack v0 (ADR 0011).

## 3. Review and sign (both signers)

Work through `REVIEW.md`. Then, with keys kept offline:

```sh
node packages/packs/sign.js keygen k1 ~/butler-keys        # once per signer; never commit *.pem
node packages/packs/sign.js sign k1 ~/butler-keys/k1.key.pem packs-out/2026.12.0
node packages/packs/sign.js verify packs-out/2026.12.0 k1=k1.pub.pem k2=k2.pub.pem k3=k3.pub.pem
```

`verify` runs the device checks: 2 valid pinned signatures, content hash, no downgrade or replay, expiry, `minClient`, known action types only. Staged rollout (cohort) and revocation lists are deferred to M3 (ADR 0011); until then a bad pack is replaced by signing a newer version.

Not built yet: the client-side pack loader. The extension still uses the built-in pack in `apps/extension/lib/core.js` (Linear issue BUT "Signed pack loader in the extension").
