# 0003. Cold start from shared workflows, adapted on the device

- Status: accepted; staged rollout and `revokes` deferred to M3 by 0011
- Date: 2026-11-28

## Decision
New users start from common workflows shared across users, learned with privacy-protecting methods (opt-in, local DP, OHTTP, no user id) and adapted to each user on the device. Shared workflows ship as packs that are versioned and signed (Ed25519, 2 of 3 offline keys), verified on the device, rolled out in stages (1/10/50/100%, 24 h soaks) and reversible (keep the last two good packs, `revokes`).

## Consequences
Pack v0 is hand-written from team dogfood (see 0008), so the signing and rollback path is exercised before any real user depends on it.
