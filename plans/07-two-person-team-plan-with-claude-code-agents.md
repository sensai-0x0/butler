# Butler: Two-person team plan with Claude Code agents

Nov 28, 2026 · @Sunyata

## At a glance

Two people, loosely split: the Head of Product owns building the right thing, the Head of R&D owns building it right. Claude Code agents and workflows multiply both, but only people decide, merge, sign and sell.

*[Diagram: Team shape · 2 roles, 9 agents, 1 shared base. See the live doc for the drawing.]*

The titles are loose: either person picks up the other's work when it is the bottleneck, and the split is reviewed at each phase gate.

## Head of Product

Owns *whether we are building the right thing*: the user, the workflows, the experience, pricing and the first customers. Decides what goes in each release.

**Owns**

- Discovery: interviews, diary studies, design partners, beta community.
- The PRD, UX doc and roadmap to first paying user; the decision log.
- Workflow selection (which workflows ship, which are cut), suggestion etiquette, onboarding and the profile page.
- Pricing, packaging and go-to-market until the first 25 paying users.
- Product metrics: acceptance, coverage, on-time share, retention, conversion.

**A loose week** (shape, not a schedule)

- About 40% with users: calls, beta feedback, partner check-ins.
- About 30% on product definition: specs, UX reviews, prototype tests.
- About 20% on go-to-market: content, community, pricing work.
- About 10% on the shared rhythm with R&D.

**Agents that extend this role:** research synthesiser, feedback triager, doc keeper, market scanner, content drafter (see the ecosystem section).

## Head of R&D

Owns *whether it works, fast and privately*: the engine, the models, the extension, the privacy guarantees and every release. Decides how things are built and when they are safe to ship.

**Owns**

- The architecture and technical spec; the Rust/WASM engine, extension, plugins and workflow graph engine.
- Models and evaluation: ranker, trust controller, timing, offline replay, off-policy estimates.
- Privacy and trust: local DP telemetry, the 20-contributor shape rule, pack signing keys (one of the 2-of-3 signers; Head of Product holds another).
- Reliability: latency budget, adapter health, incident response, store releases.
- The agent ecosystem itself: prompts, skills, scheduled runs and their guardrails.

**A loose week**

- About 50% building and reviewing, with coding agents doing first drafts in parallel.
- About 20% on evaluation and research: replays, model experiments, reading agent reports.
- About 15% on reliability and releases.
- About 15% on the shared rhythm and user calls (at least one user call a week).

**Agents that extend this role:** feature builders, reviewer, test writer, eval runner, adapter watcher, pack release assistant (see the ecosystem section).

## The Claude Code ecosystem

Agents do first drafts, sweeps and checks; the two people make every decision and every irreversible step. Each agent lives in the repo as a subagent or skill, so it is versioned and reviewed like code.

| Agent or workflow | Built as | Runs when | Produces | Serves |
| --- | --- | --- | --- | --- |
| Research synthesiser | Subagent | After each batch of interviews or diary entries | Themes, quotes, counts against the P1 gate | Product |
| Feedback triager | Scheduled run, Linear connector | Daily in beta | Feedback clustered into Linear issues, duplicates linked | Product |
| Doc keeper | Skill | On any spec or decision change | Edits proposed across PRD, spec, UX and roadmap so numbers agree | Both |
| Market scanner | Subagent with web research | Weekly | Changes in ChatGPT, Claude, Linear and competing assistants | Product |
| Content drafter | Skill | Weekly | Build-in-public posts, release notes, changelog drafts | Product |
| Feature builders | Parallel agents in separate worktrees | Per Linear issue | Branches and pull requests with tests | R&D |
| Reviewer and security reviewer | Code review and security review on every pull request | On each pull request | Findings before human review | R&D |
| Test writer | Subagent | On new modules | Unit and fault-injection tests (duplicate writes, partial failures) | R&D |
| Eval runner | Scheduled run | Nightly | Replay metrics: HR@1, calibration, trust settling, timing, latency | R&D |
| Adapter watcher | Scheduled run with a headless browser on test accounts | Daily | Selector health for ChatGPT and Claude; a fix PR when they break | R&D |
| Pack release assistant | Workflow | Each pack cycle | Candidate pack, safety replay, 20-contributor check, signing request for humans | R&D |

**Guardrails**

- Agents open pull requests and drafts; humans merge, sign packs, change pricing and talk to customers.
- No agent holds signing keys, production credentials or user data. Beta data reaches agents only as aggregates.
- The adapter watcher reads AI sites only on test accounts and within their terms.
- Every agent run leaves a short log the owner can skim in under a minute.

## Shared rhythm and focus by phase

Two people need few rituals, but the ones they keep are fixed.

- **Monday, 30 minutes:** pick the week's three outcomes; assign issues to people and to agents.
- **Thursday, 30 minutes:** demo what shipped, including agent output worth keeping.
- **Friday, 20 minutes:** metrics review from the eval runner and feedback triager; one line in the decision log for anything decided.
- **Pack signing:** both heads sign (2 of 3 keys; the third is held offline for recovery), so no release depends on one person.

| Phase | Head of Product leads | Head of R&D leads | Agents carry most of |
| --- | --- | --- | --- |
| P1 Validate | Interviews, landing page, waitlist | Capture feasibility spikes, time study | Synthesis, market scan |
| P2 Prototype | Usability sessions, design partners | Wizard-of-Oz extension, latency harness | Prototype code, test drafts |
| P3 Build | Onboarding, profile page, UX upkeep | Engine, plugins, trust controller, packs, voice | Feature branches, reviews, tests, nightly evals |
| P4 Beta | Beta community, interviews, case studies | Reliability, pack v1, eval dashboard | Feedback triage, adapter watching, evals |
| P5 Pricing | Pricing test, partner deals | Checkout and plan limits | Release notes, upgrade-flow tests |
| P6 Launch | Launch, support playbook | Store release, incident runbook | Launch content drafts, monitoring |

## Open question

As agents take on more of the drafting, the scarce resource becomes the two people's review attention. Should the team set an explicit review budget (for example, no more than 10 agent pull requests in flight, and agents that miss the bar twice get their scope cut), or let volume float and rely on the reviewer agents, accepting more risk of subtle errors reaching users?
