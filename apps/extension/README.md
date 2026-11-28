# Butler POC: Chrome extension

Butler watches ChatGPT and Claude answers (read only), and when one finishes it suggests the next step in a small chip:

- **W1 Answer to Linear issue**
- **W2 Answer to GitHub issue**
- **W3 Chat to Google Doc**

It learns from how you respond, on this device only. It starts in **dry run**, so you can try the whole flow without any tokens.

## Install (2 minutes)

1. Clone this repo somewhere you will keep it (Chrome loads the extension from that folder).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `extension` folder.
4. The Butler settings page opens. Leave **Dry run** on for a first try.
5. Pin Butler from the puzzle-piece menu, so the popup (snooze, recent runs, undo) is one click away.
6. Reload any ChatGPT or Claude tab that is already open.

Works in Chrome 116 or later, and in Edge, Brave or Arc (any Chromium browser).

## Try it

Ask ChatGPT or Claude something that ends in a bug write-up, an error with code, or a long summary. When the answer finishes:

| Key (while the chip shows) | Does |
| --- | --- |
| Tab | Open the preview |
| Tab again | Run it |
| Esc | Skip (in a chain, removes the last step) |
| Alt+1 to Alt+3, Alt+↓ | Pick or cycle the alternatives |
| Shift+Tab | Add a step. Chained steps run in parallel |
| Alt+Z | Undo the last run (within 5 minutes) |
| Alt+/ | Show every hint |

On macOS, Alt is Option. Keys are captured only while a chip is visible and focus is not in a code block. A chip you leave alone fades after 8 seconds and counts as a weak "ignore". Short, plain answers get no chip: that is the threshold working.

## Going live

Open **Settings** (right-click the icon, then Options):

- **Linear**: paste a personal API key (Linear → Settings → Account → Security & access), click *Save and load teams*, pick a default team. Undo archives the issue.
- **GitHub**: paste a fine-grained token limited to the repos you want, with **Issues: Read and write**, and set the default repo as `owner/name`. Undo closes the issue as "not planned", because tokens can't delete issues.
- **Google Docs**: works with no setup by **copying the answer as Markdown and opening docs.new**, so you paste with Ctrl/⌘+V. For direct writes, create a Google Cloud OAuth client of type *Web application* with the redirect URI shown on the settings page, enable the Drive and Docs APIs, and paste the client ID. Butler then uses the `drive.file` scope (only files Butler creates) to make a new doc each time, or to append to one "Butler log" doc. Undo deletes the new doc or removes the appended text.

Then turn off **Dry run** in settings or the popup.

## What it learns, and where

Everything stays in this browser. The **Your profile** page shows it, and lets you export it to a JSON file or delete it all instantly.

- **Responses**: accept, ignore, dismiss and undo per workflow. Each one moves that workflow's threshold τ by 0.05 × signal (accept −0.6, ignore +0.2, dismiss +0.4, undo +1.0), kept between 0.3 and 0.9. Undo weighs most.
- **Backing off**: 4 dismissals in a row, or 2 undos in 7 days, pause a workflow for 7 days. The profile page can turn it back on.
- **Spacing** between chips starts at 2 minutes. It doubles after 2 misses, halves after 2 accepts, and stays between 30 s and 30 min. The POC ships with **Demo spacing** on (a chip after every answer). Turn it off in settings to use the learned spacing.
- **Timing**: exact gaps (chip shown to accept, answer finished to chip) and whether you copy or select before acting. After 5 answers, if you mostly copy first, the chip waits for your copy or selection instead of appearing as the answer finishes.
- **Ranking**: rule-based context features (code block, error, bug or task wording, length, headings, TODO lines) set a prior. Your own accept rate takes over as responses accumulate, and is dominant by about 20.

**Privacy.** No chat text is stored: events are typed (verb, workflow, intent, length bucket) and kept 30 days. The undo log keeps only ids and links, for 7 days. Tokens are encrypted with a non-extractable WebCrypto key in the extension's own IndexedDB, which content scripts can't read. There is no telemetry and no Butler server. The only network calls go to api.linear.app, api.github.com, Google's OAuth, Drive and Docs APIs, and docs.new, and only when you run an action.

## Tested, and not tested

Tested in this build (`npm install && npm run lint && npm test && npm run e2e`):

- ESLint clean.
- 15 unit tests of the profile logic: trust controller, clipping, spacing, pauses, ranking, timing policy, typed events, and the parallel graph scheduler.
- A headless Chromium run that loads the unpacked extension against **fake** ChatGPT and Claude pages. It covers streaming detection, chip, preview, Shift+Tab chain, parallel run (two steps in about 510 ms against 800 ms in sequence), Alt+Z undo, Esc dismiss, the 8 s ignore, and the profile, options and popup pages including delete. It also runs live mode against **mocked** Linear and GitHub APIs to check request shape, auth, undo, and that tokens never reach `chrome.storage`. Rank plus render took about 7 to 10 ms.

**Not tested:**

- **The real chatgpt.com and claude.ai.** The selectors in `content/adapters.js` are best guesses (`data-message-author-role`, `stop-button`, `data-is-streaming`). If no chip ever appears, that file is the first suspect. There is also a fallback: an answer that visibly grows and then stops counts as finished.
- **Real Linear, GitHub and Google accounts.** The API calls follow the public docs and pass the mocked tests, but they have not been run against the live services.
- **The Google OAuth flow**, including Markdown import into Docs.

Not in this POC: voice, Alt+B palette, express single-Tab run, signed workflow packs, telemetry, and editing fields in the preview.

## Files

```
manifest.json          MV3 manifest (permissions: storage, identity, clipboardWrite)
background.js          service worker: single profile writer, action runner, undo log
lib/core.js            profile, trust controller, spacing, timing, ranking, graph scheduler
lib/extract.js         rule-based features and preview slots (no model)
lib/secrets.js         encrypted token store
plugins/plugins.js     Linear, GitHub, Google Docs (the only network code)
content/adapters.js    ChatGPT and Claude selectors, DOM to Markdown
content/main.js        answer detection, chip UI (Shadow DOM), keyboard
pages/                 options, profile, popup
test/                  unit tests and headless e2e
```

## Team dogfood export (opt-in)

Settings → **Team dogfood export**. Off by default. When on, Butler keeps a local log of the shape of each run (site, trigger, which steps, one coarse gap bucket, the week) and response counts. No text, titles, links, teams, repos or exact times. Use **See exactly what is exported**, then **Export to a file** and hand the file over yourself. Turning it off, or Delete everything, deletes the log. The files feed `packages/packs/` (pack v0); see `demos/dogfood/`.

## Release build

`npm run build` writes `dist/butler-extension/` without tests or tooling and strips the `butler:probe` test hook. Package that folder for the Web Store, never the source folder.
