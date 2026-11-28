# Butler MVP: PRD

Nov 28, 2026 · @Sunyata

## Problem and vision

**Positioning.** Butler is n8n-style automation that nobody has to build: it assembles workflow graphs on the fly from what you actually do, runs them only through plugins you have authorised, and grows its library from anonymised workflow shapes that many people run, matched to your own activity on your device.

People who work through AI chats repeat the same glue work dozens of times a week: copy an answer into Linear, turn a bug explanation into a GitHub issue, paste a summary into a Google Doc. Each hop costs 30 to 90 seconds and a context switch.

Butler is a browser extension that watches only the tabs you connect, learns your recurring sequences, and offers the next step as one keystroke. Like Grammarly's inline suggestion or Spotify's next track, the value is a confident, well-timed guess, not a menu. Accepted steps can run as several actions at once (for example, file a Linear issue and log its link in a Google Doc in one step).

**Who it is for (MVP)**

- **AI-heavy builders**: engineers and PMs who live in ChatGPT or Claude and track work in Linear or GitHub. 20+ AI prompts a day.
- **Operators and writers**: people who turn chats into docs, briefs and tickets in Google Drive.

**The job to be done**: "When I get a useful AI answer, help me put it where it belongs without leaving my flow."

## The three MVP workflows

We ship three workflows, each a short, frequent sequence with a clear trigger and a one-shot action. They are seeded as templates so day-one users get value before their profile has data, then personalised as the profile learns.

**One shape for all three.** Every workflow is trigger, then source (the AI answer you selected or copied), then one or more targets written through official APIs. Butler reads the AI sites but never types or sends in them. A parallel stream is simply a second target of the same run, so every workflow previews, runs and undoes the same way.

| ID | Workflow | Trigger Butler watches for | Suggested action | Optional parallel target |
| --- | --- | --- | --- | --- |
| W1 | Answer to Linear issue | Select or copy part of a ChatGPT or Claude answer that reads like a task, bug or spec | Create a Linear issue prefilled with title, body, team and labels | Add a line with the issue link to a chosen Google Doc |
| W2 | Answer to GitHub issue | Same trigger, when your history or the answer points to code (a repo name, stack trace or code block) | Create a GitHub issue in the repo you used last, answer as the body | Link the new GitHub issue to a Linear issue if one is open |
| W3 | Chat to doc | Copy of a long answer that reads like a summary, or opening a connected Doc within 2 minutes of a long chat | Append the copied answer, with a link back to the chat, to a chosen Google Doc | Create Linear issues for lines formatted as tasks (checkboxes or TODO) |

**User stories**

- As a PM, after Claude drafts a bug report, I press Tab and a Linear issue appears in my usual team with my usual labels.
- As an engineer, when ChatGPT explains a bug, I press Tab and a GitHub issue opens in the repo I used last, with the answer as the body.
- As a writer, when I finish a research chat, Butler offers to append the answer I copied to my "Research log" doc.

## Requirements

Butler must suggest within 50 ms of a trigger, act only on connected tabs, and never act without an explicit accept.

| # | Requirement | Priority |
| --- | --- | --- |
| R1 | Connect plugins one by one: ChatGPT, Claude, Linear, GitHub, Google Docs/Drive. Nothing is observed until a plugin is on. | P0 |
| R2 | Capture structured events (not keystrokes or screen content) from connected sites into a local store. | P0 |
| R3 | Detect the three workflow triggers and rank candidate next actions on the device. | P0 |
| R4 | Show one suggestion as an inline chip near the cursor. Tab accepts, Esc dismisses, a second key opens up to 3 alternatives. | P0 |
| R5 | Preview every write before it runs (issue title, team, doc target). One-click edit. | P0 |
| R6 | Run accepted actions as parallel streams with per-stream status and undo where the API allows it (archive the Linear issue, close the GitHub issue, remove the appended text from the Doc). | P0 |
| R7 | "Why this?" on every suggestion: the pattern and recent examples behind it. | P1 |
| R8 | Profile page: see, edit, pause, export and delete everything Butler has learned. | P0 |
| R9 | Quiet controls: snooze for 1 h, per-site off, "never suggest this". | P0 |
| R10 | Suggest a new workflow when a sequence repeats (3 or more times in 7 days, on 2 or more days) and offer to save it. | P1 |

**Suggestion etiquette (decided): earn trust by tracking responses.** There is no fixed confidence threshold. Butler records how each user responds to every suggestion (accept, dismiss, ignore, undo, heavy edit) and tunes, per user and per workflow, both how confident it must be and how often it may interrupt. Accepts make it a little bolder; dismissals, ignores and undos make it quieter, and an undo counts most. Low confidence still means silence, not a guess, and the user can always see and reset this in the profile page.

**Your profile leads once a workflow is established (decided).** Each workflow learns separately for each user. Once a workflow has about 20 responses from a user, that user's own activity sets when and how it is suggested, and the shared prior matters little. A widely used workflow the user has never tried can still be introduced, at most once a week, as a clearly marked "new workflow" the user can enter into or decline for good.

**Respond to the action, natively (decided).** The suggestion asks for an explicit answer, and explicit answers (run, skip, undo) teach Butler most; silence is only a weak signal. Responding must feel native: keyboard first, voice as an option, with on-screen guides that fade as the user learns them.

| # | Interaction requirement | Priority |
| --- | --- | --- |
| R11 | Keyboard: run, skip, see alternatives, pick one, chain another step and undo, all without the mouse. Key hints shown on the chip until used 5 times. | P0 |
| R12 | Compounding: add a further workflow or target to an accepted action before it runs (for example Linear issue, then also log to the doc). A chain repeated 3 times is offered as a saved workflow. | P0 |
| R13 | Voice: push-to-talk only, a short fixed set of commands ("run", "skip", "next", "also GitHub", "undo"), recognised on the device. Off by default. | P1 |
| R14 | One-page shortcut and voice guide, reachable from the chip and the profile page; shortcuts can be remapped. | P0 |

| # | Workflow graph requirement | Priority |
| --- | --- | --- |
| R15 | Every workflow, saved or chained on the fly, is a graph of steps with explicit dependencies. Steps that need another step's output run in order; independent steps run in parallel; nothing runs in parallel just because it can. | P0 |
| R16 | Ordered (procedural) steps can run alongside an asynchronous summary of the input work, which joins the result when ready (for example, posted to the doc or as an issue comment) and never delays the ordered steps. | P0 |
| R17 | A graph can only use plugins and scopes the user has authorised; Butler never suggests a step it could not run. | P0 |
| R18 | Anonymised workflow shapes that at least 20 different people run are offered to you when they match your own activity. Matching happens on your device; no profile is ever shared or compared. Shapes include coarse timing between steps; your exact timing stays on your device and decides when Butler suggests. | P1 |

**Shared starting workflows (decided).** Butler starts every user from workflows learned across all users with privacy protection, then adapts them to each person on the device. Those shared workflows ship as versioned, signed packs with a staged rollout and rollback, so a bad batch can never reach everyone at once. See the Architecture and Technical spec for how.

**Reliability first (decided).** Wherever there is a choice, Butler takes the option with fewer moving parts and lower latency: it reads AI sites but never drives them, writes only through official APIs, and fills previews with fast extraction rules rather than a generative model.

## Privacy promises and non-goals

The profile lives on your device; the server never sees raw content.

**Promises**

1. Butler sees only the sites you connect, and only the events listed in the technical spec.
2. Prompt and answer text is processed in memory on the device and never stored in the profile; only derived features (hashes, intent labels, lengths) are kept.
3. Nothing leaves the device except (a) the actions you accept, sent directly to that plugin's API, and (b) opt-in aggregate telemetry with local differential privacy. The only thing that comes down from Butler's server is a signed workflow pack, which can re-weight suggestions but never add a new action, site or permission.
4. Everything learned is visible and deletable in one click; delete is immediate and total.

**Non-goals for the MVP**

- Code editors and IDE integration.
- OS-level capture (planned after the MVP, see roadmap).
- Autonomous actions without an accept, and typing or sending prompts in AI sites on the user's behalf.
- Cloud sync of the profile across devices.
- Team or shared profiles.

## Success metrics

The north star is **accepted actions per active user per week**; the MVP succeeds if it reaches 15 with an acceptance rate of 35% or more. All targets below are proposals for the 8-week beta.

| Metric | Definition | MVP target |
| --- | --- | --- |
| Acceptance rate (trust) | Accepted / shown suggestions | 35% or more |
| Coverage (helpfulness) | Eligible moments where Butler suggested at all | 30% or more |
| Accepted actions | Per weekly active user | 15 or more |
| Time saved | Median seconds saved per accepted action, measured against the manual baseline | 30 s or more |
| Suggestion latency | Trigger to chip on screen, p95 | 50 ms or less |
| Undo rate (guardrail) | Accepted actions undone or edited heavily within 5 min | 5% or less |
| Ignore and dismiss rate (guardrail) | Shown suggestions dismissed or left untouched | 50% or less |
| Trust settling (guardrail) | Users whose personal threshold is still moving more than 0.05 a week after week 3 | 20% or less |
| Mute rate (guardrail) | Users who snooze or turn off a site in week 1 | 15% or less |
| Week-4 retention | Users still accepting at least one action in week 4 | 40% or more |

Acceptance rate alone rewards timid models, so it is always read with coverage (share of eligible moments where Butler suggested at all).

Two further measures track the interaction design: **explicit response rate** (shown suggestions answered with run, skip or undo rather than ignored; target 60% or more) and **keyboard or voice share** of responses (target 80% or more, showing that responding does not break flow).

**Timing (decided: critical to the experience).** A suggestion should arrive at the moment you would act, not before or after. Butler learns each user's own gaps between steps and times suggestions to them, and tracks **on-time share**: accepted suggestions shown within the user's usual window, target 70% or more.

## Critical risks

- **Site fragility.** ChatGPT and Claude have no public DOM contract; a UI change breaks capture. Mitigation: per-site adapters with health checks and a remote kill switch. Because Butler only reads these sites, a break silences suggestions but can never send bad data.
- **Cold start.** A new profile has no history. Mitigation: shared workflows learned privately across users (W1 to W3 at launch), shipped as signed packs and personalised on the device. Until the beta has enough users, pack v0 is written by hand.
- **Wrong-but-confident writes.** A bad Linear issue costs trust more than ten good ones earn. Mitigation: preview before write, strict confidence threshold, undo.
- **Store policy.** Broad host permissions slow Chrome Web Store review. Mitigation: optional per-site permissions requested at connect time.
- **Creepiness.** Inference that feels like surveillance kills retention. Mitigation: "Why this?" on every suggestion and a visible profile.

## Open question

Should the unit Butler predicts be the **next action** (a sequence model, like next-track) or the **whole workflow** (a retrieval problem over a library of templates, like playlist recommendation)? The first generalises to unseen workflows; the second is far easier to explain, preview and evaluate offline.
