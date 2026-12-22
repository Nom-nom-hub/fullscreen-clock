# Task queue

Updated: 2026-12-22 (UTC), cycle after 1.3.1

## Done in this cycle

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | Review 48 themed marketplace designs in a local production build: Sync (53 items), install a spread, view each in Clock Mode at 1600×900 | verification | done; layout, legibility, bounds, glow and shadow acceptable |
| 2 | Fix palette defect in studio, oled, retro, ambient, minimalist-white (same colours in 4 palettes) | defect | fixed in 20 submission JSONs; re-viewed via contact sheets and Clock Mode |
| 3 | Retro bottom-line contrast and Ambient halo opacity | polish | done; re-viewed |
| 4 | Description grammar "in a indigo" → "in an indigo"; rebuild catalog | fix | done; catalog 53 items, validator 53 valid, self-test pass |
| 5 | Alt+click / repeat-click cycling through stacked elements on the Studio canvas | feature + tests | done; 7 new tests, verified in Chromium on the local production build |
| 6 | Merge remote PR #4 (`hourCycle: inherit`, presets) and `041ca7f` into this cycle's work | sync | done; designs normalised, `tests/hour-cycle.test.ts` passes |
| 7 | Save final screenshots under `docs/screenshots` (`mkt-*.jpg`, `studio-stack-altclick.jpg`), update README and engineering records | docs | done |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.1 installer | The CSP fix and all native shell paths cannot be checked in this environment. | Install 1.3.1; open Marketplace → Sync catalog → install one item; add a third-party HTTPS catalog; open a second clock window; run Check for updates. |
| 2 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 3 | Release the marketplace palette fixes and stacked-click cycling (next patch release) | 27 corrected submission files, rebuilt catalog and the canvas change are on `main` but not in a release; the live catalog still has the identical palettes. | Bump version, add changelog entry, run the Release workflow, then Sync the catalog from the installed app to confirm the corrected palettes end to end. |
| 4 | Short release smoke checklist in `docs/WINDOWS.md` | The Windows manual checklist is long; each release needs a short must-pass list. | Trim to network, marketplace, update check, clock window restore. |
