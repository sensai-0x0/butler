# 0005. Adaptive per-user threshold balances suggestion rate against trust

- Status: accepted
- Date: 2026-11-28

## Decision
Each workflow keeps its own threshold τ on the device (pack default 0.45, clipped to 0.3–0.9), moved by η = 0.05 × signal: accept −0.6, ignore +0.2, dismiss +0.4, heavy edit +0.6, undo +1.0. Undo weighs most. Spacing adapts from 30 s to 30 min; 4 dismissals in a row or 2 undos in 7 days pause the workflow for 7 days.

## Consequences
Only the per-workflow default τ is learned across users, through the same private aggregates as packs.
