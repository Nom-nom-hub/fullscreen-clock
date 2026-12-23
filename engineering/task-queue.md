# Task queue

Updated: 2026-12-23 (UTC), cycle 1.7.0

## Done in this cycle (1.6.0)

| # | Task | Type | Verification |
| --- | --- | --- | --- |
| 1 | Collections with order, moving and Library sections | feature | ordered collections + store methods, sections/Other designs, move/reorder/rename/delete, Collections dialog Move here, portable export/import collections merge, legacy files; `tests/rel160-collections.test.ts` (9) |
| 2 | Import conflicts with counts and all-or-nothing | feature | shared Import designs preview with Replace / Keep both / Skip, live counts, built-in handling, skipped videos not stored, bundle skip-all no-op, vanished-target skip; `tests/rel160-import-conflicts.test.ts` (10) |
| 3 | Automatic day/night design per display | feature | `settings.monitors.dayNight`, whole-minute period logic, one-design fallback, equal-time day, Settings card, Present/Test/Open clock/restored/screensaver/in-window resolution, clock-window replacement preserving flags/tone/display, persistence/cleanup/dedupe remap, Rust `always_on_top`; `tests/rel160-daynight.test.ts` (14) |
| 4 | Defect pass on touched areas | fix | skip-all bundle, vanished replace target, primary schedule after second monitor, inline collection-create toggle, duplicate New collection name, saved-window chosen design; regression tests |
| 5 | Browser review and local gates | checks | Chromium 1600×900 & 1366×700 dark/light, 0 overflow, screenshots `rel160-*.png`; tsc pass; vitest 41 files / 438 tests; build pass; validator 53 valid; selftest pass; host scan clean |
| 6 | Review, release, landing and docs | release/docs | PR #18 merged at `a7ff388`, tag `v1.6.0`, Release run `51238143696` succeeded (installer 2,805,927 bytes, MSI 3,657,728 bytes, `latest.json` 751 bytes), landing `gh-pages` `136ff18` “Landing site: New in 1.6.0”; Sourcery declined over 2,500-line limit; CodeRabbit showed no posted findings; temporary workflow removed |

## Next (ordered by value, 1.7.0)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.6.0 installer | Collections, import conflicts, day/night schedules on real displays/windows, multi-monitor placement, desktop dialogs and asset playback are covered by tests/browser only. | Run checklist items 29–33 in `docs/WINDOWS.md`, then the earlier checklist. |
| 2 | Day/night transition polish for real desktop windows | Confirm seamless replacement without flicker/focus jumps when several clock windows and the screensaver are open. | On Windows, open 2–3 clock windows plus the screensaver on two displays, cross a switch and observe focus/always-on-top. |
| 3 | Signed Windows installers | Installers remain unsigned; SmartScreen warns until signed. | Load a certificate, add signing to Release, rerun installer smoke test. |
| 4 | Collection drag-and-drop and bulk actions | Ordering currently uses move buttons; a future cycle could add drag-and-drop and multi-select add/move/export. | Prototype in Library with keyboard-accessible fallback. |

## Done in this cycle (1.5.0)

| # | Task | Type | Verification |
| --- | --- | --- | --- |
| 1 | Fix 12-hour format override and show own format | fix | `hour-cycle-inherit-all-designs` migration, fresh-install markers and persisted marker check, `src/clock/hourCycle.ts`, Library badge, Settings note, Studio banner + Inspector notice + **Use app setting**; `tests/rel150-hour-cycle.test.tsx` (7) + isolated analog AM/PM test + browser reproduction/fix check |
| 2 | Portable design export/import with assets and honest limit | feature | `src/schema/portable.ts`, `src/schema/io.ts`, `src/services/portable.ts`, Library **Export set…**, Settings backup; strict all-or-nothing validation (remote media rejected, MIME/name checks, inline video limit, bundle alarms, collection mapping), base64/magic/byte sizes, video remap + rollback + in-flight cleanup guard, variant cleanup, 200-design limit on every add path incl. marketplace, 40-video and 72 MB UTF-8 caps, legacy/own format policy, Rust `write_export` limit; `tests/rel150-portable.test.ts` (20) + browser export/clear/import/broken-file check |
| 3 | Review single-display Saved/Open clock windows cards | fix | `savedWindowDisplayOptions`, disabled `This display` picker, normalized legacy display key, conditional copy; browser viewed 1600×900, 1366×700, 390×844 dark and light with 0 horizontal overflow; `tests/rel150-polish.test.ts` |
| 4 | Quiet polish pass | polish | strict backup/delete/window failures, single toast, restore rollback, plain backup errors, Open clock windows retry notice, Library empty-state wording, Library card role group with real focusable buttons and button test assertions; `tests/rel150-polish.test.ts` (9) |
| 5 | Local gates | checks | `tsc` pass; vitest 38 files / 405 tests pass; `npm run build` pass; validator 53 valid; selftest pass; host scan clean |
| 6 | Review, release, landing and docs | release/docs | PR #17: Sourcery 20 + CodeRabbit 13 findings, all 33 fixed before merge; merged at `7c7b845`, tag `v1.5.0`, Release run `51229886120` succeeded (installer 2,799,633 bytes, MSI 3,653,632 bytes, `latest.json` 751 bytes), landing `gh-pages` `d9b416b` “Landing site: New in 1.5.0” |

## Next after 1.5.0 (historical)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.5.0 installer | Portable file dialogs/export, desktop asset reads, migration of real user data, 72 MB `write_export` and real clock windows are covered by tests/CI/browser only. | Run checklist items 25–28 in `docs/WINDOWS.md`, then the earlier checklist. |
| 2 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until signed. | Load a certificate, add signing to Release, rerun smoke test. |
| 3 | Check a full 48 MB video portable round trip on Windows and in a browser | Tests use a small MP4 header; large-file memory, base64 size and 72 MB boundary were not exercised end to end. | Export a design with a near-48 MB video, import on another machine, play it back. |

## Done in this cycle (1.4.0)

| # | Task | Type | Verification |
| --- | --- | --- | --- |
| 1 | Local video backgrounds from disk | feature | Studio Video file picker, IndexedDB `fullscreen-clock-assets` / desktop `assets/` via `save_asset` + SQLite metadata, `asset://` + poster in design JSON only, `assetProtocol` scope `$APPDATA/assets/**`, `protocol-asset` Cargo feature, missing/unreadable colour fallback, reduced-motion still, cleanup of unused assets; unit + Rust tests + browser checks |
| 2 | Idle and fullscreen screensaver | feature | `mode: fullscreen` default, idle timer + Settings button + global `Ctrl+Alt+L` (`screensaver`), cursor hidden, unconditional exit on any key/mouse/pointer/touch/wheel, per-display saver windows, sibling dismissal, activity relay, pending-launch cancel, partial-launch fallback; unit/source tests + browser checks |
| 3 | Per-monitor design assignment | feature | runtime monitor refresh on focus/resize/visibility/refresh event/15s/resume, stable monitor keys (name+resolution), preserved assignments across unplug/reorder, live monitor props for Library/Settings, single-display UI hides pickers/manager but keeps saved-window management; unit/source tests + browser checks |
| 4 | Review PR #16 (Sourcery 21 + CodeRabbit 18) | review | all 39 findings read and fixed before merge; full triage table in `engineering/quality-report.md`; local gates re-run after fixes |
| 5 | Local gates | checks | `tsc` pass; vitest 35 files / 368 tests pass; `npm run build` pass; validator 53 valid; selftest pass; host scan clean |
| 6 | Cut 1.4.0 and verify URLs | release | tag `v1.4.0` at `ca20266`, run `51219734798` success (10 Rust tests, 35 files / 368 frontend tests), installer 2,792,919 bytes HTTP 206, MSI 3,645,440 bytes HTTP 200, `latest.json` 1.4.0 (751 bytes), latest release v1.4.0 |
| 7 | Landing, CHANGELOG, WINDOWS.md, README, engineering records | docs | `gh-pages` `73be7b3` “Landing site: New in 1.4.0”, live New in 1.4.0 (2) / Version 1.4.0 (3); docs updated with real release facts |

## Done in this cycle (1.3.9)

| # | Task | Type | Verification |
| --- | --- | --- | --- |
| 1 | Triage all Sourcery inline comments on PRs #2, #4, #5, #6, #10, #11 | review | 23 comments judged against main: 16 fixed, 7 skipped as already fixed/no longer real, 0 rejected; full table in `engineering/quality-report.md` |
| 2 | Fix valid PR #2/#4 findings | fix | Settings section handoff accepted-only (`navigate.ts`, `App.tsx`, `Settings.tsx`); `hour-cycle-inherit-installs` migration incl. variants; starter template `inherit`; tests + browser |
| 3 | Fix valid PR #5 findings | fix | extras-only load, revision lock/force in `db.rs`, serialized saves + saved-base three-way merge in `appStore.ts`/`stateMerge.ts`; Rust + TS tests |
| 4 | Fix valid PR #6 findings | fix | `guardOpenDesign` keep-draft, `pendingOpen.ts` queue/sequence handshake with listener-before-take/retries, Rust pending seq/conditional clear, labelled-only close after accept, modal above clock; tests + browser |
| 5 | Fix valid PR #10/#11 findings | fix | `tests/theme-palettes.test.ts` active-visible colours, rgba/hsl/8-digit parsing, transparent/dormant exclusion, empty image/video fallback; self-tests |
| 6 | Address Sourcery + CodeRabbit review on new PR #15 | fix | Sourcery 12/12 fixed, CodeRabbit 9/9 fixed (2 already fixed before posting); CodeRabbit skipped re-review (<10 stars); commits `3171ec46`, `d1e4528b`, merged `1e0375b` |
| 7 | Local gates | checks | `tsc` pass; vitest 32 files / 335 tests pass; `npm run build` pass; validator 53 valid; selftest pass; host scan clean |
| 8 | Cut 1.3.9 and verify URLs | release | first run `51206718815` failed Rust test (revision-less test snapshots); test fixed in `cebb7d5`, tag moved; run `51209231562` success: 7 Rust tests, 32 files / 335 TS tests, installer 2,762,542 bytes HTTP 206, MSI 3,600,384 bytes HTTP 200, `latest.json` 1.3.9 (751 bytes), latest release v1.3.9 |
| 9 | Landing, CHANGELOG, WINDOWS.md, README, engineering records | docs | `gh-pages` `bfdce5a` “Landing site: New in 1.3.9”, live shows New in 1.3.9 (2) and Version 1.3.9 (3); docs updated with real release facts

## Done in cycle 1.7.0

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | Upgrade lock-in tests for 1.5.0/1.6.0 + docs check + release body note | release | done; `tests/rel170-upgrade.test.ts`, `docs/UPDATES.md`, `docs/WINDOWS.md` item 34, `release.yml` |
| 2 | Collection drag-and-drop ordering + bulk add/move/export + keyboard/screen-reader paths | feature | done; store, Library UI, live region, `tests/rel170-collections.test.ts` |
| 3 | Atomic in-place desktop day/night switch, minute debounce, window opened during switch | feature | done in source; `apply_clock_updates` in Rust, debounce + follow-up pass; Rust CI only |
| 4 | Defect pass over 1.6 collections/import/day-night with regression tests | fix | done; backup settings restore, malformed collections, duplicate Replace, mixed-skip empty collections, screensaver assignment |
| 5 | Full checks, browser review, PR, tag `v1.7.0`, release assets, landing, docs | release | done; tsc, 456 tests, build, validator 53 valid, selftest, host scan; PR #19 merged `df3311ca`, tag `759cc3bb`, Release run `51245088910` success, installer 2,817,153 bytes + sig, MSI 3,674,112 bytes + sig, latest.json 1.7.0; landing `153dfa86`; helper workflow removed |
| 6 | Address Sourcery findings on PR #19 | fix | 14/14 fixed in `cb14b334`; 3 regression tests added; CodeRabbit posted no findings |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.7.0 installer | Upgrade data retention, in-place multi-window day/night switching, opened-at-switch windows, collections and import controls need a real Windows PC with WebView2. | Run `docs/WINDOWS.md` checklist items 34–38 on Windows 10/11, including installing over 1.5.0 or 1.6.0. |
| 2 | Check the new Settings single-display Saved/Open clock windows cards visually | Review fixes kept these existing cards available on one display after the 1.4.0 browser pass. | Open Settings → Display on one display in dark and light at 1600x900, 1366x700 and 390x844; confirm no overflow or clutter. |
| 3 | Add Sourcery + CodeRabbit review handling to every new PR | Owner standing rule: every PR must be followed by reading Sourcery and CodeRabbit comments and fixing valid findings before the next release. | After opening a PR, fetch `pulls/{n}/comments` and issue comments; record findings in the next cycle's triage table before cutting the release. |
| 4 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |
| 5 | Review the recoloured palette designs visually | The 28 designs in seven families were recoloured by hue shift in 1.3.6 and not viewed on a Windows display. | Open a few (minimal, luxury, terminal, futuristic) in Studio or a clock window; check contrast and readability. |

## Done in this cycle (1.3.8)

| # | Task | Type | Verification |
| --- | --- | --- | --- |
| 1 | Triage every Sourcery inline comment on PRs #7, #9, #13, #14 and CodeRabbit summaries | review | 29 inline comments judged against main: 28 fixed, 1 already fixed on main (`origin === 'imported'` guard on uninstall), 0 rejected; CodeRabbit no defects; full table in `engineering/quality-report.md` |
| 2 | Fix valid PR #7 findings with regression tests | fix | shared uninstall/reinstall keeps designs, ownership-aware dedupe, remap history + saved windows, adoption only imported/searches staged/`uniqueName`; tests in `tests/marketplace.test.ts` |
| 3 | Fix valid PR #9 findings | fix | Expand works ≤1080px (default rail, 900px browser check 228px width), brand fits (177.4 < 183.0), nav `aria-label`, `storage` sync, collapsed dot visible, reduced-motion scroll auto |
| 4 | Fix valid PR #13 findings | fix | preview sanitize + remote media strip, generation counter, 5 s retry, continuous observer pause, clear on any sync; fake-timer tests for stale response/retry; CSS/source checks for pauses |
| 5 | Fix valid PR #14 findings | fix | variant accent/elements, HSL + low-saturation, colour-key-only shift, loop toggle/data-loop, entrance loop off, background + audio pause, reduced-motion keeps loops; tests in `tests/accent-color.test.ts` |
| 6 | Redesign Utilities page | UI | header one-line purpose, Timers and Schedule & conditions groups, 5 icon cards, empty state/form panel, hover/focus, dark + light, 3/2/1 columns; all actions browser-checked; screenshots `rel138-utilities-*.jpg` |
| 7 | Cut 1.3.8 and verify URLs | release | tag `v1.3.8` at `2038ac1`, run `51189638590` success, 31 files / 313 tests, installer 2,757,220 bytes HTTP 206, MSI HTTP 200, `latest.json` 1.3.8 |
| 8 | Landing, CHANGELOG, WINDOWS.md (1.3.8 section + checklist), README, engineering records with triage list | docs | `gh-pages` commit `cee980c`; live page checked |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.8 installer | The 1.3.8 Utilities redesign, sidebar fixes and Sourcery fixes are verified in Chromium/unit tests and CI, not in the installed Windows webview. | Run the short checklist in `docs/WINDOWS.md` “Windows smoke-test checklist for 1.3.6, 1.3.7 and 1.3.8”: Utilities actions, sidebar Expand at ≤1080px, storage dot and accessible names, preview pause/retry/sync, variant accent, loop off, reduced-motion scroll and audio pause. |
| 2 | Add Sourcery + CodeRabbit review handling to every new PR | Owner standing rule: every PR must be followed by reading Sourcery and CodeRabbit comments and fixing valid findings before the next release. | After opening a PR, fetch `pulls/{n}/comments` and issue comments; record findings in the next cycle's triage table before cutting the release. |
| 3 | Click through preview security/retry, variant accent and audio pause in a browser | These 1.3.8 fixes are covered by unit tests, CSS/source checks and fake-timer tests, not an end-to-end browser run. | Use a synthetic package with a remote image background and a failing fetch; open a design with a variant and change accent; scroll a Library card with an audio visualizer. |
| 4 | Review the recoloured palette designs visually | The 28 designs in seven families were recoloured by hue shift in 1.3.6 and not viewed on a Windows display. | Open a few (minimal, luxury, terminal, futuristic) in Studio or a clock window; check contrast and readability. |
| 5 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 6 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |

## Done in this cycle (1.3.7)

| # | Task | Type | Verification |
| --- | --- | --- | --- |
| 1 | Confirmed PR #13 (`21171fb`) and PR #14 (`dedb46a`) files on main | check | all present and matched main (head `662c70c`) by SHA-1; both merged after the 1.3.6 tag; no source changes needed |
| 2 | Marketplace previews | verification | Designs 51 cards / 51 live previews / 0 placeholders, each 312×175; “flip” 5 cards with green, violet, cyan, pink accents; Plugin contents “1 design · 1 component” and “2 shaders”; Installed hides search/source; screenshots `rel137-marketplace-*.jpg` |
| 3 | Library cards and scrolling | verification | imported Aurora Grid last: 5 action icons and display picker inside, 0 horizontal overflow at 1366×700 and 1600×900; smooth scrollTop 942 → … → 469, `.page.is-scrolling` pauses visible previews; screenshots `rel137-library-*.jpg` |
| 4 | Studio Accent color and looping animations | verification | Midnight #FFB86B → #4FC3F7 changed seconds/glow/rule, background unchanged; Pulse and Float moved after 5 s in Studio and Present (infinite); screenshots `rel137-studio-*`, `rel137-present-*` |
| 5 | Cut 1.3.7 and verify URLs | release | tag `v1.3.7` at `47d4ab7`, run `51179910167` success, 31 files / 304 tests, installer 2,755,980 bytes HTTP 206, MSI HTTP 200, `latest.json` 1.3.7 |
| 6 | Landing, CHANGELOG, WINDOWS.md (1.3.6 + 1.3.7 smoke checklist), README, engineering records | docs | `gh-pages` commit `27c4481`; live page checked |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.7 installer | All 1.3.6/1.3.7 browser behaviour is verified in Chromium and CI, not in the installed Windows webview. | Run the short checklist in `docs/WINDOWS.md` “Windows smoke-test checklist for 1.3.6 and 1.3.7”: colour popover, Marketplace tabs and previews, Library cards, Accent color, looping Pulse/Float in Present. |
| 2 | Check the new previews against the live GitHub raw catalog inside the Windows webview | Previews download packages from the source; CSP allows `raw.githubusercontent.com`, but it is not tested in the installed app. | Sync catalog, scroll Designs, confirm every card loads and Sync clears the cache so previews reload. |
| 3 | Review the recoloured palette designs visually | The 28 designs in seven families were recoloured by hue shift in 1.3.6 and not viewed on a Windows display. | Open a few (minimal, luxury, terminal, futuristic) in Studio or a clock window; check contrast and readability. |
| 4 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 5 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |

## Done in this cycle (1.3.6)

| # | Task | Type | Verification |
| --- | --- | --- | --- |
| 1 | Confirmed PR #8 (`4ce4dfe`) files on main | check | all three present and matched `4ce4dfe`; PR #8 was already inside the 1.3.5 tag (merged while 1.3.5 was pushed) |
| 2 | Colour popover at 1600×900, 1366×700, 390×844 and a short window | verification | stayed inside viewport at all sizes, flipped above near bottom, scrolled at 1366×160 (scrollHeight 172 > 142); screenshots `rel136-popover-*.jpg` |
| 3 | Marketplace tabs | verification | Designs 51 / Plugins 2 / Installed 0, then Installed 1 after installing Aurora Grid; search and source filter on first two, hidden on Installed; screenshots `rel136-marketplace-*.jpg` |
| 4 | `npm test` in Release workflow; guard test runs in CI | CI | run `51175023898` log: 30 files, 299 tests passed, guard 4 tests |
| 5 | Fix Windows CI failures | fix | CRLF normalization in `tests/regressions.test.ts` (`0dfd203`); palette colours for 28 designs in 7 families from PR #11 test (`360868f`) |
| 6 | Cut 1.3.6 and verify URLs | release | tag `v1.3.6` at `bc07580`, run `51175023898`, installer 2,754,197 bytes HTTP 206, MSI HTTP 200, `latest.json` 1.3.6 |
| 7 | Landing, CHANGELOG, WINDOWS.md, README, engineering records | docs | `gh-pages` commit `a6aac56`; live page checked |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.6 installer | Colour popover and tabs are verified in Chromium and CI, not in the installed Windows webview. | Install 1.3.6 over 1.3.5; in Design Studio on a narrow window open background and element colours near edges; in Marketplace switch tabs, search, install one design and check counts; check the 1.3.4/1.3.5 checklist items. |
| 2 | Review the recoloured palette designs visually | The 28 designs in seven families were recoloured by hue shift to satisfy the palette test; colours were not viewed in the app. | Open a few (minimal, luxury, terminal, futuristic) in Studio or a browser, check contrast and readability, adjust hues if needed. |
| 3 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 4 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |

## Done in cycle 1.3.5

| # | Task | Type | Verification |
| --- | --- | --- | --- |
| 1 | Confirmed on main, file by file, that PR #5/#6 code and PR #7 (`9a3c84a`) are present | check | all present: `db.rs` (`state_extra`, `user_version = 2`, 3 Rust tests), `windows.rs` (`open_in_studio`), `services/dedupe.ts`, store uses `dedupeDesigns` and `applyDesignRemap`; no restore needed |
| 2 | Guard test against old snapshots removing merged code | test | `tests/merged-code-guard.test.ts`; fails with `dedupe.ts` removed, passes restored; 296 tests pass |
| 3 | Browser check of duplicate cleanup on a synthetic old state | verification | Library Favorites view: 1 card "Aurora Bokeh", favorite star active; saved state: one design, favorite and monitor assignment `"0"` on `design-market-a`; screenshot `rel135-dedupe-library.jpg` |
| 4 | Push docs and records file by file | process | explicit 7-path tar (guard test, 3 version files, CHANGELOG, WINDOWS.md, screenshot), no whole-tree archive |
| 5 | Cut 1.3.5, verify latest/latest.json/installer | release | tag `v1.3.5` at `e314f34`, run `51166543591` success, installer 2,752,913 bytes HTTP 206, MSI HTTP 200, `latest.json` 1.3.5 |
| 6 | Landing "New in 1.3.5", CHANGELOG, WINDOWS.md, README, engineering records | docs | `gh-pages` commit `8339624`; live page checked |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.5 installer | Duplicate cleanup is verified by unit tests and a synthetic browser state, not by an installed app updating a real older library. | Install 1.3.5 over 1.3.4 on a PC with an old library that has "Name" and "Name 2" copies; check Library shows one, favorite/monitor assignment are kept, reinstall keeps one; also check the 1.3.4 checklist items. |
| 2 | Add the frontend tests to the Release workflow or a CI workflow | The guard test only protects the tree when tests are run; the Release workflow currently runs only Rust tests. | Add `npm test` before the build in `release.yml` (or a pull_request workflow) and confirm it passes on Windows. |
| 3 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 4 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |

## Done in cycle 1.3.4

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | Restore PR #5 (`a2f98a6`) and PR #6 (`06e52cb`) on `main` from the exact `06e52cb` files after the 1.3.3 docs push reverted them | fix | done; 6 files restored, not rewritten |
| 2 | Rust tests for `state_extra` and 1.3.3 migration run in CI | verification | done; `Run Rust tests` step added to Release workflow, 3 tests passed in run `51163032556` |
| 3 | Browser check: Library → Present → Edit in Studio and Studio → Present → Edit in Studio land in Studio with the same design | verification | done; screenshots `rel134-edit-from-library.jpg`, `rel134-edit-from-studio.jpg` |
| 4 | Bump to 1.3.4, cut release, verify latest/latest.json/installer | release | done; tag `v1.3.4` at `fc48bd1`, latest, installer 206, MSI 200, latest.json 1.3.4 |
| 5 | Landing site "New in 1.3.4", CHANGELOG, WINDOWS.md, README, engineering records | docs | done; `gh-pages` commit `96149dc` |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.4 installer | The desktop fixes are covered by Rust tests and the browser path, not by an installed app. | Install 1.3.4 over 1.3.3 (expect SmartScreen warning); install a marketplace design and relaunch to confirm the install record stays; press Edit in Studio from a clock window; check for updates. |
| 2 | Keep PR files out of future bulk docs pushes | The 1.3.3 bootstrap tar overwrote PR #5 and #6 on `main`; that forced this cycle. | Push docs through file-level commits or tar only the changed docs files, never the full tree, and check `git diff --stat` against `main` before pushing. |
| 3 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 4 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |

## Done in cycle 1.3.3

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | English 24-hour word wording: drop "o'clock"; "fourteen oh five", "twenty one hundred" | fix | done; 12-hour wording unchanged; unit tests added |
| 2 | Letter grid: keep 24h phrase fallback, no 24h grid | decision | done; OLED 24h shows phrase, verified |
| 3 | Analog AM/PM indicator Auto / On / Off, default Auto | feature | done; Inspector → Dial segmented control; Auto shows only in 12h, 24h unchanged; all three states screenshotted |
| 4 | Bump to 1.3.3, CHANGELOG, WINDOWS.md, README, engineering records | release/docs | done |
| 5 | Cut release 1.3.3 through the Release workflow | release | done; run `51159364921` success, tag `v1.3.3`, latest, installer 206, MSI 200, latest.json 1.3.3 |
| 6 | "New in 1.3.3" on the landing site | docs | done; `gh-pages` commit `608a2cc` |
| 7 | Live catalog browser checks at 1600×900 and 1366×700 in 12h and 24h | verification | done; 7 catalog designs + Analog On/Off + Sun arc, 40 screenshots `rel133-*.jpg` |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Windows PC smoke test of the 1.3.3 installer | All native shell paths and the installed updater cannot be checked in this environment. | Install 1.3.3 (expect SmartScreen warning); Settings → About → Check for updates; set Hour cycle to 12h and check Flip, Analog Auto, Word and Binary in a clock window; Marketplace → Sync catalog. |
| 2 | Studio → History restore check in a real browser | Backup recovery is verified; History restore is still unit-tested only. | Save two versions of a design, restore the older one, confirm the canvas and saved data. |
| 3 | Code-sign the Windows app and installers | Installers are unsigned; SmartScreen warns until they are signed with an EV or OV certificate. | Buy or load a certificate, add signing to the Release workflow, rerun the smoke test. |
| 4 | Short release smoke checklist in `docs/WINDOWS.md` | The Windows manual checklist is long; each release needs a short must-pass list. | Trim to network, marketplace, update check, clock window restore. |

## Done in cycle after 1.3.2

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
