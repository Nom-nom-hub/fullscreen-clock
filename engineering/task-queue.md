# Task queue

Updated: 2026-12-22 (UTC), cycle 1.3.1

## Done in this cycle

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | Keep PR #1 (Presets tab React #310) and add regression coverage | fix + tests | done — `tests/regressions.test.ts` |
| 2 | Keep PR #2 (Utilities → Weather settings) and add regression coverage | fix + tests | done — `tests/regressions.test.ts`; verified on local production build |
| 3 | Marketplace page scroll: wrap content in `.page` like Library/Studio | defect | fixed — wheel input verified at 1440×900, 1366×700, 390×844 |
| 4 | Windows CSP: allow GitHub raw, GitHub API and HTTPS catalog hosts in `connect-src` | defect | fixed in `src-tauri/tauri.conf.json`, documented, covered by test; not runnable on Windows here |
| 5 | House rule: no internal hosting host names in repo, docs, app copy, replies | rule | enforced by `tests/house-rules.test.ts`; repo-wide search clean |
| 6 | Version 1.3.1: bump package, Tauri config, Cargo.toml | release | done |
| 7 | Changelog and Pages landing site for 1.3.1 | docs | done |
| 8 | Release 1.3.1 through the Release workflow; verify `latest.json` and installer links | release | done |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Real-browser check of backup recovery and version history on a local production build | Only unit-tested. Corrupt local state and confirm recovery from the newest backup; restore a manual version in Studio → History. | Settings → Storage → Back up now; corrupt the stored state; reload; check the recovery notice and restored designs. |
| 2 | Test Marketplace sync and third-party catalog in the installed Windows shell | The CSP fix cannot be verified in a browser tab. | On a Windows PC with the 1.3.1 installer: Sync catalog, install one item, add a third-party HTTPS catalog. |
| 3 | Select stacked elements on the Studio canvas (Alt+click cycles overlapping elements) | Real use: a large element (for example the audio visualizer) blocks clicks on the clock below; Layers tab works around it. | Add modifier/repeat-click cycling in `Canvas.tsx` selection hit-testing. |
| 4 | Add a small Windows smoke checklist run to the release workflow notes | The manual checklist in `docs/WINDOWS.md` is long; split must-pass items for each release. | Trim to network, marketplace, update check, clock window restore. |
