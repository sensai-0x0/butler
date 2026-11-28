# 0010. Infer data dependencies from value provenance on the device

- Status: deferred by 0011 (code removed from the MVP; restore from commit fe3b53f)
- Date: 2026-11-28
- Deciders: Sunyata
- Linear: "Pattern miner builds graphs from provenance edges"

## Context
Design review weak spot B1: edges in a workflow graph are data dependencies (spec rule 3), but nothing recorded data flow. Mined workflows could only be linear (no parallelism) or guessed (wrong parallelism), so "workflows built on the fly" could not safely run steps in parallel.

## Decision
Before M1, Butler records value provenance on the device (`apps/extension/lib/provenance.js`):

1. A successful action's outputs (issue key and URL, `owner/repo#n`, Doc id) are normalised and hashed with a per-device salt, then kept in session storage for 30 minutes (200 entries at most).
2. A later step's input is tokenised the same way. A hash match is a data edge from producer to consumer.
3. The profile keeps only counts per typed node pair (`{ seen, linked }`), never values or hashes.
4. For learned workflows, a step depends on an earlier one unless the evidence shows independence. That means 2 or more links make it **depends**, and 5 or more runs with a link share under 30% make it **independent**. With less evidence than that, the steps run in order, which is the more reliable option. User chains from one answer read only the source and stay parallel.
5. Delete everything removes the table, the counts and the salt.

## Consequences
- The miner and saved workflows get real dependency graphs, and the scheduler parallelises only what the evidence allows.
- Exact matching misses retyped or paraphrased values, so it errs towards running in order (slower, never wrong). A locality-sensitive variant is a possible later step, measured on labelled replays.
- Team export and library shapes may later carry the inferred edge (node to node, with its port). That extends the closed vocabulary in `teamlog.js`, so it needs its own change with both founders' review.
- The hash is FNV-1a 64 with a salt. That is enough for values that never leave the device and expire in 30 minutes. It is not a MAC, and must not be reused for anything that leaves the device.
