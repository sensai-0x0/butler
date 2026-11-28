# 0008. Dogfood: the founders' own team export becomes pack v0

- Status: accepted
- Date: 2026-11-28
- Linear: see the "Dogfood" issues in the import

## Context
Pack v0 has to be written by hand (too few contributors for DP). The founders do these handoffs daily.

## Decision
The extension gets an opt-in, local-only **Team dogfood export** (off by default). It records only the shape of each run, the ISO week, a coarse gap bucket and per-workflow response counts, under a strict closed-vocabulary validator (`apps/extension/lib/teamlog.js`). It never records text, titles, links, teams, repos, run ids or exact times, and nothing leaves the device until the user saves the file. Turning it off deletes the log; clearing it rotates the random contributor id.

`packages/packs/build-pack.js` turns the founders' exports into an unsigned draft pack in the spec's format plus a review checklist. Core templates W1–W3 always ship; chains ship only with at least 3 runs, an undo rate of 20% or less and a fail rate of 50% or less. Accept priors are capped at 20 pseudo-counts so the founders' habits never outweigh a new user's own responses. Chains from a single contributor are flagged for review.

## Consequences
The signing (`packages/packs/sign.js`). `demos/dogfood/run-demo.js` runs the whole loop on synthetic data in CI and verification path runs from the first pack. Real exports are never committed (`.gitignore`). Two founders are a tiny, unrepresentative sample; pack v0 priors stay weak on purpose, and the beta (pack v1) replaces them.
