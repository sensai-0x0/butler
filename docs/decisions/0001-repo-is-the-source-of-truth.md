# 0001. The repo is the source of truth; Linear holds work, Drive holds evidence

- Status: accepted
- Date: 2026-11-28

## Context
Two founders plus Claude Code agents need one place where specs and code agree.

## Decision
Code, plans (`plans/`) and decisions (`docs/decisions/`) live in this repo and are versioned together. Linear holds the work (team `BUT`, labels Product, R&D, agent-ok, privacy; cycles follow the roadmap milestones). Google Drive holds non-code material. The repo links to Drive for evidence, never the other way round. Branches are named `BUT-<n>-<slug>` so the Linear GitHub integration links and closes issues.

## Consequences
Doc changes go through PRs. Agents work only from `agent-ok` issues and never merge.
