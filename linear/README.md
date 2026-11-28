# Linear setup

No Linear connector was available when this was set up, so this is an import file plus manual steps (about 10 minutes).

1. **Team:** create team **Butler** with key **BUT** (so branches like `BUT-42-chip-timing` link).
2. **Labels:** `Product`, `R&D`, `agent-ok`, `privacy`.
3. **Cycles:** 3-week cycles following the roadmap milestones (CSV `Cycle` column):
   - M0 Foundations (weeks 1–3)
   - M1 First workflow (weeks 4–6)
   - M2 Workflow graphs (weeks 7–9)
   - M3 Shared learning and voice (weeks 10–12)
   - M4 Private beta (weeks 13–20; split into cycles as you go)
   If Linear's importer does not map `Cycle`, import first and bulk-assign by filtering on the description, or keep the column as a label.
4. **Import:** Settings → Import/Export → CSV, file `butler-linear-import.csv`. Priority uses Linear's scale (1 urgent … 4 low). Estimates are points.
5. **GitHub integration:** Settings → Integrations → GitHub, connect the `butler` repo, turn on "close issue on merge".

The two `Dogfood:` issues are the ones to start this week.
