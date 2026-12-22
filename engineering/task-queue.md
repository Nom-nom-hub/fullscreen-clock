# Task queue

Updated: 2026-12-22 (UTC), cycle 1.3.1

## Done in this cycle

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | Keep PR #1 (Presets tab React #310) and add regression coverage | fix + tests | done |
| 2 | Keep PR #2 (Utilities → Weather settings) and add regression coverage | fix + tests | done; verified on local production build |
| 3 | Marketplace page scroll: wrap content in `.page` like Library/Studio | defect | fixed; wheel input verified at 1440×900, 1366×700, 390×844 |
| 4 | Windows CSP: allow GitHub raw, GitHub API and HTTPS catalog hosts in `connect-src` | defect | fixed, documented, covered by test; not runnable on Windows here |
| 5 | House rule: no internal hosting host names in repo, docs, app copy, replies | rule | enforced by `tests/house-rules.test.ts`; search clean |
| 6 | Version 1.3.1 bump, changelog, Pages landing site update | release | done |
| 7 | Release 1.3.1 through the Release workflow | release | done; workflow success; `latest.json` and installer links checked |
| 8 | Backup recovery check in a real browser (next objective) | verification | done; recovery toast and restored state verified on local production build |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.1 installer | The CSP fix and all native shell paths cannot be checked in this environment. | Install 1.3.1; open Marketplace → Sync catalog → install one item; add a third-party HTTPS catalog; open a second clock window; run Check for updates. |
| 2 | Select stacked elements on the Studio canvas (Alt+click or repeat-click cycles overlapping elements) | Real use: a large element (for example the audio visualizer) blocks clicks on the clock below; the Layers tab works around it. | Add modifier/repeat-click cycling in `Canvas.tsx` hit-testing; add a test for the pick order. |
| 3 | Version history restore check in a real browser | Backup recovery is now verified; Studio → History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 4 | Short release smoke checklist in `docs/WINDOWS.md` | The Windows manual checklist is long; each release needs a short must-pass list. | Trim to network, marketplace, update check, clock window restore. |
