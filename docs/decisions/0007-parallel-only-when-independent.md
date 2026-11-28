# 0007. Parallel only where steps are independent; prefer the reliable option

- Status: accepted
- Date: 2026-11-28

## Decision
The scheduler derives parallelism from data edges and never adds it. Ordered steps run in order, with async summary nodes alongside that may feed only joins or final nodes. Limits: 8 nodes, depth 4, 4 concurrent per run, 2 per plugin. At every design choice pick the more reliable option, aiming for minimal latency and a logical workflow structure.
