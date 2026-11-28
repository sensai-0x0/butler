# Packs

- `drafts/<version>/`: unsigned drafts from `tools/pack/build-pack.js`, with `REVIEW.md`.
- Signed packs are promoted to `packs/butler.core/<version>/` only after both signers sign and `verify` passes.

Pinned public keys go in `packs/keys/` once the three signing keys exist. Private keys never enter this repo.
