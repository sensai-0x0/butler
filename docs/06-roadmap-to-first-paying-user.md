# Butler: Roadmap to first paying user

Nov 28, 2026 · @Sunyata

## At a glance

Butler goes from idea to first paying user in about 30 weeks: 8 weeks proving the problem and the interaction, 12 weeks building the MVP, then a beta that runs the pricing test and the launch in parallel.

*[Diagram: Roadmap to first paying user · 6 phases, 32 weeks. See the live doc for the drawing.]*

The first payment is expected from a design partner during the pricing test, before the public launch; the launch then targets 25 paying users by week 32.

## Phase by phase

Weeks count from kickoff. Phases 3 and 4 are the MVP roadmap's M0 to M4; the new work is validation before the build and monetisation after it.

| Phase | Weeks | Product (Head of Product) | R&D (Head of R&D) | Go-to-market | Exit gate |
| --- | --- | --- | --- | --- | --- |
| P1 Validate the problem | 1 to 4 | 15 interviews with AI-heavy PMs and engineers; 5-day diary study of copy-paste handoffs; baseline seconds per handoff | Instrumented time study on the team's own work; feasibility spikes on ChatGPT and Claude capture | Landing page with the "next step, one key" promise; waitlist; 3 communities seeded | 10 of 15 interviewees do the W1 handoff 5+ times a week; 200 waitlist sign-ups |
| P2 Prototype | 5 to 8 | Clickable chip prototype; 8 usability sessions on Tab, Tab, Esc and chaining | Wizard-of-Oz extension: rules-only W1 suggestions in dogfood; latency harness | Waitlist survey on willingness to pay; 5 design partners recruited | Team and partners use W1 daily; median time saved 30 s or more |
| P3 Build the MVP | 9 to 20 | PRD and UX kept current; onboarding and profile page | MVP roadmap M0 to M3: graph engine, 3 workflows, trust controller, signed packs, voice | Privacy policy, store listing draft, beta invite list of 500 | All M0 to M3 gates passed |
| P4 Private beta | 21 to 28 | Weekly beta review; pricing interviews; discovery and express-run tuning | Pack v1 from beta aggregates; reliability fixes; eval dashboard | Beta community channel; 3 case studies from design partners | PRD targets met: 35% acceptance, 40% week-4 retention |
| P5 Pricing test | 25 to 30 | Packaging, pricing page, upgrade moments in the product | Licensing, Stripe checkout, plan limits enforced on the device | Price test across two cohorts; founder-led sales to design partners | 10% or more of active beta users start checkout |
| P6 Paid launch | 29 to 32 | Launch plan, support playbook | Public Chrome Web Store release; incident runbook | Product Hunt and community launch; integration directories (Linear, GitHub) | First paying user; then 25 paying users as the follow-on target |

## Pricing and packaging hypothesis

Free must prove the habit; paid must sell the graphs. These are starting hypotheses for the P5 test, not decisions.

| Plan | Price (hypothesis) | Includes | Why someone upgrades |
| --- | --- | --- | --- |
| Free | $0 | The 3 starting workflows, single-step runs, keyboard, 30-day profile | Habit forms; Butler proves time saved |
| Pro | $10 to $15 per user per month (test $12) | Unlimited chaining and saved workflow graphs, express run, voice, discovery of shared workflows, full history | Chains and saved graphs are where most time is saved |
| Team (after first revenue) | Per seat, later | Shared workflow libraries inside a company, admin controls | Not built before the first paying user |

**Upgrade moments.** The third time a user chains steps, the first time they try to save a workflow, and the first voice command. Never a paywall in the middle of a run.

**Value proof shown to the user.** "Butler saved you 42 minutes this month", computed on the device from accepted runs against each workflow's manual baseline.

## Go-to-market and the funnel

The first paying user will come from the design partners or the waitlist, not from a launch, so go-to-market starts in week 1 and stays founder-led until P6.

| Stage | Definition | Target by week 32 |
| --- | --- | --- |
| Waitlist | Signed up on the landing page | 1,000 |
| Installed | Extension installed and one plugin connected | 500 |
| Activated | First accepted run within 24 hours of install | 60% of installed |
| Retained | Accepting runs in week 4 | 40% of activated |
| Paying | Started a paid plan | First by week 30; 25 by week 32 |

**Channels, in order of expected yield**

1. Design partners (5 from P2): direct conversations, first payment ask in P5.
2. Communities where AI-heavy builders already gather (Linear, Claude and ChatGPT user groups, indie-hacker forums): build-in-public posts with short screen recordings of Tab, Tab.
3. Integration directories (Linear integrations, GitHub Marketplace listing for the GitHub App) at P6.
4. Product Hunt and a launch post in P6, timed after 3 case studies exist.

**Positioning line.** "Your next step, one key away. Butler learns the workflows you repeat between ChatGPT, Claude, Linear, GitHub and Docs, and runs them on the device."

## Kill criteria and risks

Each gate has a stop-or-pivot rule, so the team learns early instead of building for 32 weeks on hope.

| At | If | Then |
| --- | --- | --- |
| P1 gate | Fewer than 6 of 15 interviewees repeat the handoff weekly | Pivot the starting workflows or the audience before writing code |
| P2 gate | Wizard-of-Oz suggestions save under 15 s median | Rethink the trigger and preview; do not start the MVP build |
| P4 midpoint | Week-2 retention under 25% | Freeze new features; fix timing and trust controller first |
| P5 gate | Under 3% of active users start checkout | Retest packaging (team plan first, or usage-based) before launch |

- **Biggest risk to first revenue:** users love the free three workflows and never chain. Mitigation: chaining is taught in onboarding and the upgrade moment fires on the third chain.
- **Schedule risk:** Chrome Web Store review in P6. Mitigation: unlisted listing goes through review in P4.
- **Capacity risk:** two people. Mitigation: the agent workflows in the team plan, and no Team plan before first revenue.

## Open question

Should the first paid offer be per-user Pro, or a design-partner "founding team" deal (fixed annual price, shared workflow library, direct line to the founders)? The second gets revenue sooner and deeper feedback, but tests a Team product that the MVP deliberately does not build.
