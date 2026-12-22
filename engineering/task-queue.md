# Task queue

Updated: 2026-12-22 (UTC), cycle after 1.3.2

## Done in this cycle (cycle after 1.3.2)

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | Audit every renderer at App 12h/24h; fix missing or wrong AM/PM cues | fix | done; Flip AM/PM card, Digital always AM/PM in 12h, Word follows App cycle + period, Binary hour cycle + label, Analog optional indicator, static "24H" labels removed |
| 2 | Tests for each renderer's 12h/24h output; keep suite green | tests | done; `tests/twelve-hour.test.tsx` added, 28 files / 290 tests pass |
| 3 | Browser checks at 1600×900 and 1366×700 in 12h and 24h | verification | done; 35 screenshots `docs/screenshots/hourcycle-*.jpg` |
| 4 | Document renderer rules, limitations and owner choices in `docs/WINDOWS.md`; update engineering records and README | docs | done |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Owner decision on English 24-hour wording, 24h letter grid and default analog AM/PM indicator | Three choices left open on purpose | Pick wording ("It is fourteen o'clock" vs "fourteen hundred"); keep grid fallback or design a 24h grid; keep indicator off or on by default. |
| 2 | Windows PC smoke test of the 1.3.2 installer | All native shell paths and the installed updater cannot be checked in this environment. | Install 1.3.2 (expect SmartScreen warning); set Settings → Time → Hour cycle to 12h and check Digital, Flip, World Clock, Binary, Word and Analog in a real clock window. |
| 3 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 4 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed with an EV or OV certificate. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |

## Done in cycle 1.3.2

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | Bump version to 1.3.2 and add the CHANGELOG 1.3.2 section | release | done; `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` at 1.3.2 |
| 2 | Cut release 1.3.2 through the Release workflow | release | done; tag `v1.3.2`, installer, MSI, `.sig` files, `latest.json`; marked latest, not draft, not pre-release |
| 3 | Verify the live catalog serves the corrected palettes | verification | done; 53 items, 51 designs fetched, 5 families × 4 distinct palettes, 45 hour-cycle values all `inherit` |
| 4 | Sync the live catalog in a local production build, install Studio Rose and OLED Fern, screenshot Clock Mode | verification | done; 53 items synced, both installed, corrected colours shown at 1600×900 |
| 5 | "New in 1.3.2" on the landing site and in CHANGELOG.md | docs | done; `gh-pages` commit `c2541a5`, live page checked |
| 6 | Note in `docs/WINDOWS.md` on older copied designs and per-element hour cycle "App" | docs | done |
| 7 | Release workflow: publish from an existing tag, log the publish step | fix | done; first run failed at Publish, second run succeeded |
| 8 | Update README and engineering records; keep house rules | docs | done; repo-wide search for internal host names clean, website badge kept |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.2 installer | All native shell paths and the installed updater cannot be checked in this environment. | Install 1.3.2 (expect SmartScreen warning); Settings → About → Check for updates; Marketplace → Sync catalog → install Studio Rose and OLED Fern; add a third-party HTTPS catalog; open a second clock window; set Settings → Time → Hour cycle to 12h and confirm stock and marketplace clocks follow it. |
| 2 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 3 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed with an EV or OV certificate. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |
| 4 | Short release smoke checklist in `docs/WINDOWS.md` | The Windows manual checklist is long; each release needs a short must-pass list. | Trim to network, marketplace, update check, clock window restore. |
