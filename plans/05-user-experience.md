# Butler MVP: User experience

Nov 28, 2026 · @Sunyata

## Principles

Butler should feel like a colleague who hands you the next thing at the right moment and is quiet otherwise. Six rules decide every screen below.

1. **One suggestion, one key.** A single chip, its best guess, answered with Tab or Esc. Alternatives are one key away, never shown by default.
2. **Right moment over more moments.** Timing is learned from your own gaps between steps; silence beats a badly timed chip.
3. **See before it writes.** Every run shows one preview of the whole workflow graph. Nothing is written before you confirm.
4. **Everything undoable.** One key undoes the whole run for 5 minutes.
5. **Your profile, visible.** "Why this?" on every chip; everything learned is viewable, editable and deletable.
6. **Native, not a new app.** Butler lives in the page as an overlay that matches the site's light or dark theme, never a separate window you must visit.

## The suggestion chip

Butler has one surface in the page: a chip that appears next to the text you acted on, grows into a preview, can take extra steps, and becomes a receipt. Without chaining, Tab from the preview goes straight to the receipt.

*[Diagram: Suggestion chip wireframe · 4 states. See the live doc for the drawing.]*

| State | Appears | Leaves by |
| --- | --- | --- |
| Chip | At your usual moment after a trigger | Tab (preview), Esc (skip), 8 s untouched (fades, weak ignore) |
| Preview | After Tab | Tab (run), Esc (back to the page), Shift+Tab (chain) |
| Chained preview | After Shift+Tab | Tab (run all), Esc (remove last step) |
| Receipt | After a run | Fades after 8 s into the toolbar icon; undo stays for 5 minutes |
| Paused | A site's layout changed, or you snoozed | Toolbar icon shows why; nothing appears in the page |

## Journeys

All three workflows follow the same five beats: you act in an AI answer, the chip appears at your usual moment, you glance at the preview, one key runs it, and a receipt with undo confirms it.

**W1 Answer to Linear issue** (Priya, a PM, in Claude)

1. Claude finishes a bug write-up. Priya selects the "Steps to reproduce" section.
2. The chip appears beside the selection: "Create Linear issue in Mobile · Tab". It arrives on the selection because Priya usually reads before acting.
3. Tab opens the preview: title from the first heading, the selection as body, team Mobile and label Bug from her last three issues.
4. Tab again runs it. The chip becomes a receipt: "MOB-482 created · Open · Alt+Z undo".

**W2 Answer to GitHub issue** (Sam, an engineer, in ChatGPT)

1. ChatGPT explains a stack trace and suggests a fix. Sam copies the explanation.
2. Because the answer has a code block and Sam's last issue went to `api-server`, the chip reads "Create GitHub issue in api-server · Tab".
3. Sam presses Alt+Down: the alternative "Create Linear issue in Platform" appears. Alt+Down again returns to GitHub; Tab, then Tab, runs it.

**W3 Chat to doc** (Lee, a writer, in Claude)

1. After a 40-message research chat, Claude writes a summary. Lee copies it.
2. The chip reads "Append to Research log · Tab". The preview shows the text, a link back to the chat, and two lines starting with TODO, each marked "also create a Linear issue".
3. Lee unticks one TODO with the arrow keys and Space, then presses Tab. The doc append and one issue run in parallel; the receipt lists both.

## Chaining and the graph preview

Chaining turns one suggestion into a small workflow graph without leaving the keyboard, and the preview always shows what runs in order and what runs alongside.

1. From the chip or preview, Shift+Tab opens "Add a step", listing up to 3 targets that fit this answer (ranked by the engine, only authorised plugins).
2. Arrow keys and Enter, or a voice phrase such as "also GitHub", add a step. Repeat to add more (up to 8 steps).
3. The preview redraws as a graph in plain language:
   - "1. Create Linear issue → 2. Create GitHub issue linked to it" (in order, because step 2 needs step 1's id)
   - "Alongside: Summarise the answer → then append both links and the summary to Research log"
4. One Tab runs the whole graph. The receipt shows each step's status as it completes.
5. After the same chain runs 3 times, the receipt offers "Save as a workflow?". A saved chain is then suggested as one chip.

The preview never shows parallelism the user has to reason about; it shows order only where order exists ("needs step 1"), and groups everything else under "Alongside".

## Timing behaviour

A chip should arrive when you would have acted, so Butler times each workflow to your own habits and stays silent when it cannot help.

| Your habit (learned on the device) | What Butler does |
| --- | --- |
| You act as soon as an answer finishes | Chip appears as streaming ends, before you reach for the mouse |
| You read, then select or copy | Chip appears on the selection or copy, never during reading |
| You usually do the step yourself in under 2 s | No chip; Butler is slower than you here |
| You chain a second step a few minutes later | The next step is offered on the receipt when it is usually due, not straight away |
| You ignored or dismissed the last two chips | Gap before the next chip doubles (30 s to 30 min range) |

New users start from the timing bucket of the matching shared workflow (under 10 s, 10 to 60 s, 1 to 10 min, longer) and move to their own timing after about 10 runs. A chip that is not answered fades after 8 s and counts as a weak "ignore".

## Keyboard, voice and guides

Every answer to Butler is one gesture, keyboard first, with voice mapping onto the same commands.

| You want to | Keyboard (while a chip is showing) | Voice (hold Alt+V) | On-screen hint |
| --- | --- | --- | --- |
| See the preview, then run | Tab, then Tab | "run" | "Tab run" |
| Skip | Esc | "skip" | "Esc skip" |
| See another option | Alt+Down | "next" | "⌥↓ more" |
| Pick option 1 to 3 | Alt+1 to Alt+3 | "two" | Numbers beside options |
| Add a step | Shift+Tab | "also GitHub" | "⇧Tab add step" |
| Undo the last run | Alt+Z (5 min) | "undo" | On the receipt |
| Open Butler anywhere | Alt+B | Hold Alt+V, say a workflow | In the toolbar menu |
| See every shortcut | Alt+/ | "help" | "?" on the chip |

**Express run.** Once a workflow has run 20 times without an undo, the chip shows its preview line inline ("MOB · Bug · 'Login fails on iOS 18'") and a single Tab runs it.

**Guides that fade.** Key hints sit on the chip until you have used each one 5 times, then disappear; "?" brings them back. The first chip ever shown has a one-line coach mark: "Tab to see it, Tab again to run, Esc to skip".

**Voice states.** While Alt+V is held, a small mic dot pulses on the chip. A recognised command flashes in words ("run") before it acts; below 0.8 confidence the chip asks "Did you mean run?" and waits for Tab or Esc. Voice is off until switched on in settings, and audio never leaves the device.

**No surprises in the page.** Keys are captured only while a chip is visible and you are not inside a code block, so every site keeps its own shortcuts.

## Undo, errors and quiet modes

Recovering from Butler must always be cheaper than the time it saved.

- **Undo.** The receipt stays for 8 s, then folds into the toolbar icon, where the last 5 runs keep their undo for 5 minutes. Undo reverses the whole graph in reverse order (archive the Linear issue, close the GitHub issue, remove the appended text) and says exactly what it did.
- **Partial failure.** A failed step shows in red on the receipt with the reason in plain words ("GitHub: no access to api-server"). Finished steps stay; the receipt offers "Retry" or "Undo all". Steps that depended on the failed one show as "Skipped".
- **Site changed.** If a site's layout breaks capture, Butler goes quiet on that site and the toolbar icon shows "Paused on ChatGPT"; nothing wrong can be written because Butler only reads AI sites.
- **Quiet modes.** Snooze 1 h from the toolbar, "Off on this site", and "Never suggest this" from the "?" menu all take effect at once.
- **Butler backs off by itself.** Four dismissals in a row, or two undos in a week, pause that workflow for 7 days; the profile page says so and offers "Turn back on".

## Onboarding from an empty profile

A new user gets a useful first suggestion within their first AI session, because the shared starting workflows do the work until their own profile exists.

1. **Install (under 60 s).** One screen: "Butler suggests your next step in ChatGPT, Claude, Linear, GitHub and Google Docs. It only reads sites you connect, and learns on this device." Button: "Connect apps".
2. **Connect apps.** A checklist of the five plugins. Each asks for its permission only when ticked, with one line on what it allows and what it never does. Skipping is fine; workflows that need a missing app are simply never suggested.
3. **Pick your starting workflows.** The three starting workflows are pre-ticked when both ends are connected. One toggle: "Share anonymous workflow patterns to improve suggestions" (off by default, with a link to exactly what is sent).
4. **Try it once.** A 20-second practice chip on a sample answer teaches Tab, Tab and Esc. It can be skipped.
5. **First real chip.** Uses the shared prior and the pack's default timing. Its "Why this?" says "Common workflow, not yet learned from you".
6. **After about 20 responses per workflow**, "Why this?" switches to "Based on your last 20 runs", and timing and threshold are fully yours.
7. **Discovery, at most weekly.** A shared workflow that fits your activity may appear once, marked "New", with "Try" or "Not for me"; "Not for me" retires it.

## Privacy and profile controls

The profile page answers three questions in plain words: what Butler knows, why it suggests, and how to make it forget.

| Area | What you see | What you can do |
| --- | --- | --- |
| Your workflows | Each workflow with runs this week, acceptance, and its usual timing ("usually within 10 s of copying") | Rename, pause, delete, reset to the shared default |
| How bold Butler is | Per workflow: "Suggests when fairly sure" to "Suggests only when very sure", from your responses | Reset, or nudge one step bolder or quieter |
| Why this? | For each workflow, the share from your own history versus the shared prior | Open the last 5 examples behind it |
| Connected apps | Each plugin, its permission in one line, last used | Disconnect (removes every workflow using it at once) |
| Sharing | Off or on; what is sent (anonymous workflow shapes with coarse timing, never content); budget used this week | Turn off; see the last report in readable form |
| Data | Size of the stored profile, retention (events 30 days, undo log 7 days) | Export to a file; Delete everything (instant, no server step) |

**Promises shown on the page.** Butler reads only connected sites. Text is never stored. Nothing leaves the device except actions you run and, if you opt in, anonymous workflow shapes that at least 20 people share, plus noise-protected usage counts.

## Open question

Express run drops the separate preview after 20 clean runs, trading a moment of review for speed. Should that switch be automatic, as drafted, or should Butler only offer it ("Run this one with a single Tab from now on?") so the user owns the moment their trust becomes automation, at the cost of one more prompt?
