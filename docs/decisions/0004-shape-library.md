# 0004. Library matching on anonymised shapes, 20-contributor minimum, coarse timing

- Status: accepted
- Date: 2026-11-28

## Decision
Butler matches workflow shapes, never people or whole profiles, filtered by the user's general preferences on the device. A shape is node kinds, plugin, action, edges and one coarse timing bucket per edge (<10 s, 10–60 s, 1–10 min, >10 min). A shape enters a pack only when a noisy count (Laplace, ε = 1) of distinct rotating tokens is 20 or more. Exact timing stays on the device. The hand-written pack v0 is exempt.

## Consequences
No profile vector or group id is computed for the server. Avoid machinery beyond the single threshold check.
