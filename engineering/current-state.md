# Current state

Updated: 2026-12-23 (UTC), cycle 1.7.0 release

## Cycle 1.7.0 (shipped)

- **Upgrade lock-in.** `tests/rel170-upgrade.test.ts` boots 1.5.0-shaped and 1.6.0-shaped persisted state and checks library designs, collection order/members, saved clock windows, per-display assignments and day/night schedules survive `init()`. `docs/UPDATES.md` has an “Upgrading from an older version” check; `docs/WINDOWS.md` item 34 has the desktop check; the Release workflow body now carries the 1.5.0/1.6.0 upgrade note and the unsigned SmartScreen reminder.
- **Collections finished.** Library adds collection drag handles, card drag reorder inside a collection, drag from Other designs to a collection, card checkboxes, a bulk bar (Select shown, Add to collection…, Move to collection…, Export selected, Clear), a bulk add/move dialog with create-and-apply, per-card move up/down buttons, and a polite live region for move announcements. Store adds `moveCollectionTo`, `moveCollectionDesignTo` and `applyDesignsToCollection`. CSS additions keep the existing visual language.
- **Atomic desktop day/night switching.** Rust `apply_clock_updates` emits `clock-update` only to each target window, carries the current design snapshot, and stores per-window design/theme overrides read by `list_clock_windows` and `get_clock_window_update`; it never shows, moves or focuses a window. The frontend debounces schedule passes (120 ms), aligns minute ticks with `msUntilMinuteBoundary`, updates `ClockMode` in place with its scheduled tone, queues passes while busy, retries a partial batch, reads the pending update when a clock window listener mounts after an emit, and re-plans when a window opens during a pass (`fsc:clock-window-opened`).
- **Defect pass with regression tests.** Bundle import restores validated settings with design-id remapping; saved collections are sanitized (unique names, deduped ids/members, existing designs only); same-name repeated designs in one import file cannot both Replace one target and the store guards repeated replaces; mixed-skip bundles keep originally empty collections but not collections emptied by Skip; fallback screensaver uses the primary display assignment when no schedule is active.
- **Review and release.** Sourcery posted 14 findings on PR #19; all 14 fixed in `cb14b334` (see CHANGELOG 1.7.0 “Bot review fixes”). PR #19 merged at `df3311ca0b4970a0c794c0ccf3ad90de07053d1f`; `v1.7.0` tagged at `759cc3bb`; Release run `51245088910` succeeded; installer 2,817,153 bytes + `.sig` 448, MSI 3,674,112 bytes + `.sig` 448, `latest.json` 751 bytes (1.7.0); range HTTP 206, `releases/latest` v1.7.0. Landing `gh-pages` `153dfa86` authored `github-actions[bot]`, live shows New in 1.7.0 ×2 / Version 1.7.0 ×3. Temporary helper workflow removed.
- **Checks.** `npx tsc --noEmit`, full Vitest suite 45 files / 456 tests, `npm run build`, marketplace validator (53 submissions valid), validator selftest and host-name scan pass. Browser review at 1600×900 and 1366×700 dark/light: zero horizontal overflow, bulk bar, Move to collection dialog, collection reorder by button and by HTML5 drag, per-design move controls. Screenshots `docs/screenshots/rel170-library-bulk-*.png` and `rel170-bulk-move-dark-1600x900.png`.
- **Not checked on a real Windows PC:** installing 1.7.0 over real 1.5.0/1.6.0 data, in-place WebView2 clock-window updates across real displays (no flash/focus jump, tone and always-on-top kept), a window opened at the switch, and the real Windows screensaver. Rust tests and the Windows build run in Release CI only.

## Cycle 1.6.0 (shipped)

- **Collections.** `Collection` remains an ordered record (`id`, `name`, `designIds`, `createdAt`); store methods add `renameCollection`, `reorderCollection`, `addToCollection`, `removeFromCollection`, `moveDesignBetweenCollections`, `reorderCollectionDesign` and idempotent `createCollection` by case-insensitive name. Library now renders collection sections in chosen order, empty-collection guidance, an **Other designs** section, per-section move/rename/delete, per-card move up/down/remove in a collection, and a Collections dialog with **Move here** (removes from other collections and adds here). Deleting a design cleans collections.
- **Portable collections.** `DesignExport`/`DesignsExport` gained optional `collections`; `src/schema/io.ts` validates them for all kinds and returns `collections` (missing means `[]`). `src/services/portable.ts` exports only collections containing chosen designs for design/set exports (filtered to the exported members) and keeps every collection name/order for bundles; import merges same-name collections, keeps existing members and appends mapped imported members, and older files without collections import cleanly. `applyDesignRemap` remaps day/night schedule ids when duplicate designs merge at load.
- **Import conflict controls.** `src/services/portable.ts` adds `planPortableImport`, `importPlanCounts`, `normalizedImportChoice` and `importPortableText(..., { choices })`; `AppStore.importDesignsResolved` applies replace/keep/skip in one state update. Same-name matching is case-insensitive; custom designs are replaceable (replace keeps id, name, origin, createdAt and updates content), built-ins only Keep both/Skip, default choice Keep both. `src/components/ImportPreviewModal.tsx` is shared by Library and Settings → Storage and shows live counts, per-conflict segmented choices, built-in note, new-design names and bundle collection/alarm counts. Skip-all (including bundles) is a no-op; skipped videos are not stored; replace/skip do not count toward the 200 custom-design limit.
- **Automatic day/night design.** `DayNightSchedule` lives in `settings.monitors.dayNight`, keyed `primary` for one display and stable display key for multiple, sanitized on load by `sanitizeDayNightMap`; `src/services/dayNight.ts` has strict HH:MM parsing, whole-minute `timeOfDayPeriod` (stable at boundaries, equal times keep day), `scheduleForMonitor` with legacy-key and primary fallback, `effectiveDesignForMonitor` (period design, other period design, then assignment/default; missing design handled), `planClockWindowScheduleUpdates`, `removeDesignFromSchedules` and `scheduledDesignForPeriod`. `src/services/screensaver.ts` applies schedules to screensaver targets; `src/services/useMinuteNow.ts` ticks once just after each minute. App resolves schedules in `openClockInternal`, restored saved windows, screensaver targets and the in-window clock, and replaces open clock windows at a switch (open new first, close old; preserves display, tone, alwaysOnTop, screensaver flag). Settings → Display adds the per-display Day and night design card with badge, one-design and equal-time notes. Rust `ClockWindowInfo` adds `always_on_top` parsed from `top=1` and new windows append `&top=1`; Rust compile/tests run in Release CI only.
- **Defects fixed during the 1.6.0 pass (each with regression coverage):** skip-all bundle now returns before collections/alarms/videos; a replace whose existing target vanished is skipped instead of added outside capacity; `scheduleForMonitor` falls back to `primary` on the primary display after a second monitor appears; Library's inline collection-create adds instead of toggling out when the name exists, the New collection dialog rejects duplicate names, and saved clock windows store the chosen design id rather than the current scheduled period.
- **Browser review (Chromium, local dev build):** Library collection sections, Import designs preview dialog with counts/choices, and Settings → Display day/night card viewed at 1600×900 and 1366×700 in dark and light; zero horizontal overflow. Own screenshots saved under `docs/screenshots/rel160-*.png`. Automated switch timing and desktop window replacement are unit-tested; real Windows multi-window behavior is left for a Windows PC.
- **Local gates:** `npx tsc --noEmit` pass; `npx vitest run` 41 files / 438 tests pass (new: `rel160-collections` 9, `rel160-import-conflicts` 10, `rel160-daynight` 14); `npm run build` pass; marketplace validator 53 valid; validator self-test pass; host-name scan clean. No local Rust toolchain.
- **Release, landing and docs:** PR #18 merged to `main` at `a7ff388debc403a3964287592e9cd09fc291c646`; tag `v1.6.0` at the same commit. Release run `51238143696` succeeded: Rust tests, frontend tests (41 files / 438 tests), build and publish. Assets: `Fullscreen.Clock_1.6.0_x64-setup.exe` 2,805,927 bytes + `.sig` 448; `Fullscreen.Clock_1.6.0_x64_en-US.msi` 3,657,728 bytes + `.sig` 448; `latest.json` 751 bytes (version 1.6.0). HTTP checks: installer range 206, MSI 200, release page 200. Landing `gh-pages` `136ff1859d1e3c994859a9b13b084e0d69743524` “Landing site: New in 1.6.0” (authored `github-actions[bot]`): live page New in 1.6.0 ×2, Version 1.6.0 ×3, `new160` ×2, no `1.5.0`. Bots: Sourcery declined over 2,500-line OSS limit (2,711 changed lines); CodeRabbit showed “review in progress” after manual request and posted no findings; none left unaddressed. Temporary workflow removed; `main` workflows are `marketplace.yml` and `release.yml`.

## Cycle 1.5.0 (shipped)

- **12-hour bug fixed.** Root cause: pre-1.5.0 custom/imported designs kept explicit `hourCycle: "24h"` / word-clock `mode: "24h"` and silently overrode Settings → Time. `HOUR_CYCLE_ALL_MIGRATION = 'hour-cycle-inherit-all-designs'` runs once on load and makes non-built-in, non-marketplace-installed designs (base and variants) inherit. `src/clock/hourCycle.ts` adds own-format detection; Library cards, Settings → Time, Studio banner and Inspector notice show own format; **Use app setting** switches an element back to inherit.
- **Portable design export/import.** `src/schema/portable.ts`, `src/schema/io.ts`, `src/services/portable.ts`, `src/services/videoBackground.ts`, Library and Settings. Single designs, design sets (`kind: "designs"`, up to 200) and backups carry referenced local videos as base64; import validates the whole file (JSON, app, kind, schema, designs, embedded images/SVG, embedded video below the 4,000,000-character schema limit, no remote media URLs, asset references, base64, magic, extension and matching MIME, asset kind, 48 MB per video, 72 MB as UTF-8 bytes, 40 videos, 200 designs, bundle collections/alarms) before changing anything, stores videos under fresh ids with an in-flight cleanup guard, remaps base/variant refs, maps restored collections to their saved designs and rolls back stored videos plus state when saving fails. Pre-1.5 files without `formatPolicy: "preserve"` inherit Settings; 1.5 exports keep deliberate own formats. `MAX_LIBRARY_DESIGNS = 200` is enforced by imports, `saveDesign`, `duplicateDesign`, `createBlankDesign` and `installMarketplaceItem`; existing-library collisions get new design ids. `write_export` limit in `src-tauri/src/commands/filesystem.rs` raised to 72 MB (Rust build/tests in Release CI only).
- **Single-display saved/open cards reviewed.** `savedWindowDisplayOptions` in `src/services/monitors.ts` returns one display choice on a single display; Settings card uses a disabled Select labelled `This display` (or real monitor name) and the description drops “display”. Browser-viewed at 1600×900, 1366×700, 390×844 dark and light: no horizontal overflow.
- **Quiet polish.** Backup list/actions show plain errors instead of an empty list; manual backup/restore shows one toast; failed restores keep the current designs; desktop backup and window lookups use strict variants so failures reach the UI; Open clock windows card shows a retry notice; Library empty states distinguish search/filter miss from empty library; Library cards use `role="group"` with real buttons inside (keyboard focus, no nested fake button). Single-display saved windows ignore a stale numeric display key and show **This display**.
- **PR #17 review:** Sourcery posted 20 inline findings and CodeRabbit 13; all 33 were valid and fixed in two review commits before merge (remote media rejection, inline-video truncation, MIME/name checks, export count/video/UTF-8 limits, capacity recheck and normal-action limits, collection mapping, bundle alarm validation, persistence rollback, cleanup guards, variant cleanup, fresh-install markers, strict backup/window errors, single toast, restore rollback, display picker normalization, stronger tests). Full triage table in `engineering/quality-report.md`. Sourcery's re-review check was skipped after the follow-up pushes and CodeRabbit's automatic review is disabled below 10 stars, so the latest commits were checked locally with the full gates rather than re-reviewed by bots.
- **Local gates:** `npx tsc --noEmit` pass; `npx vitest run` 38 files / 405 tests pass; `npm run build` pass; marketplace validator 53 valid; selftest pass; host-name scan clean. New tests: `tests/rel150-hour-cycle.test.tsx` (7), `tests/rel150-portable.test.ts` (20), `tests/rel150-polish.test.ts` (9); updated `tests/schema.test.ts`, `tests/backups.test.ts`, `tests/history.test.ts`, `tests/storage.test.ts`.
- **Browser checks (local dev server, Chromium):** reproduced 12-hour override with seeded old custom 24h design (global 12h, preview 21:07), then confirmed migration, own-format badge `My design · Own 24-hour format`, Studio banner count 1 with **Use app setting** (click cleared banner and switched draft preview to 12h), and Settings → Time note. Export set modal with Clear + Include Video Pilot produced `kind: "designs"` 17,241-byte JSON carrying a 24-byte MP4 (32 base64 chars); after clearing localStorage/IndexedDB, import stored the video under fresh id `asset-mxzhwvaz-vwc0ay` (24 bytes) and remapped `src`/`assetId`; broken design import showed `Import failed · Design 1 “Broken” is broken: its elements list is missing or not a list.` with 13 cards before/after and one asset unchanged. Single-display Settings cards viewed at all three sizes and both themes. The remapped MP4 was not played back in `<video>`, and Windows desktop paths were not exercised.
- **Not checked on a real Windows PC:** Tauri `write_export` (72 MB), `save_asset`/desktop asset file reads for portable export, desktop file dialogs, installed migration of real user data, multiple real clock windows and a real second display. Rust tests and the Windows build run only in Release CI.
- **Release facts:** PR #17 (`release/1.5.0`) merged to `main` at `7c7b84521b9f167306d9348b330c412d398546b1`; tag `v1.5.0` at the same commit. Release workflow run `51229886120` on `windows-latest` completed with success: `Run Rust tests` (10 tests in source), `Run frontend tests` (38 files, 405 tests), `Build app and installers` and `Publish release`. Assets: `Fullscreen.Clock_1.5.0_x64-setup.exe` 2,799,633 bytes, its `.sig` 448 bytes, `Fullscreen.Clock_1.5.0_x64_en-US.msi` 3,653,632 bytes, its `.sig` 448 bytes, `latest.json` 751 bytes. Checked after publish: `releases/latest` → `v1.5.0` (not draft, not pre-release); `latest.json` → `"version": "1.5.0"`; installer range HTTP 206 (`bytes 0-1023/2799633`); MSI HTTP 200 (3,653,632 bytes); release page HTTP 200. Landing `gh-pages` commit `d9b416bc0050a0d4a024b7fd488764e25f079ffb` “Landing site: New in 1.5.0” authored `github-actions[bot]`; live page has `New in 1.5.0` (2), `Version 1.5.0` (3), `id="new150"` (1) and no `1.4.0`; temporary workflows removed, `main` workflows are `marketplace.yml` and `release.yml`.

## Release and repository (1.5.0)

- Latest published version: **v1.5.0**. Tag `v1.5.0` points at `7c7b84521b9f167306d9348b330c412d398546b1` (merge of PR #17 from branch `release/1.5.0` at `6959818920473bb4590d176ecedba075de8cbca4`, including docs commit; PR #17 had 33 Sourcery + CodeRabbit findings, all fixed before merge).
- Release run `51229886120` on `windows-latest` succeeded: `Run Rust tests`, `Run frontend tests`, `Build app and installers`, `Publish release`. Assets: `Fullscreen.Clock_1.5.0_x64-setup.exe` (2,799,633 bytes), `.sig` (448), `Fullscreen.Clock_1.5.0_x64_en-US.msi` (3,653,632 bytes), `.sig` (448), `latest.json` (751 bytes).
- Checked after publish: `releases/latest` → `v1.5.0` (not draft, not pre-release); `latest.json` version 1.5.0; installer HTTP 206 for 1024 bytes (`bytes 0-1023/2799633`); MSI HTTP 200; release page HTTP 200.
- Public site: https://nom-nom-hub.github.io/fullscreen-clock/ (`gh-pages` `d9b416bc0050a0d4a024b7fd488764e25f079ffb`, “Landing site: New in 1.5.0”, authored `github-actions[bot]`); live page has New in 1.5.0 ×2, Version 1.5.0 ×3, `id="new150"` ×1, no `1.4.0`; temporary landing workflow removed.
- Not checked on a real Windows PC: portable export/import through desktop file dialogs and `write_export`/`save_asset`, installed migration of real user data, real clock windows and a real second display. No local Rust toolchain; Rust tests and the Windows build ran in Release CI only.

## Release and repository (1.4.0, previous)

- Latest published version: **v1.4.0**. Tag `v1.4.0` points at `ca20266bddce744bd436188b05b75ae6e8dedd57` (merge of PR #16 from branch `596690a69a6c3c426af9c1e0263eb42625a641a0`). Release workflow run `51219734798` on `windows-latest` completed with success: `Run Rust tests` succeeded (10 tests: 7 existing db tests plus 3 filesystem tests), `Run frontend tests` succeeded (35 files, 368 tests), `Build app and installers` and `Publish release` succeeded.
- Release assets: `Fullscreen.Clock_1.4.0_x64-setup.exe` (2,792,919 bytes), its `.sig` (448 bytes), `Fullscreen.Clock_1.4.0_x64_en-US.msi` (3,645,440 bytes), its `.sig` (448 bytes), and `latest.json` (751 bytes).
- Checked after publish: `releases/latest` → `v1.4.0` (not draft, not pre-release); `releases/latest/download/latest.json` → `"version": "1.4.0"` (751 bytes); installer URL answers HTTP 206 to a 1024-byte range request (`bytes 0-1023/2792919`); MSI answers HTTP 200; release page HTTP 200.
- Public site: https://nom-nom-hub.github.io/fullscreen-clock/ (`gh-pages` commit `73be7b31aa76fefb5adacc0dc451bb8b7fe353f8`, “Landing site: New in 1.4.0”, authored `github-actions[bot]`); live page shows `New in 1.4.0` (2), `Version 1.4.0` (3), `id="new140"` (1), and no `1.3.9` text.
- Source for 1.4.0: PR #16 reviewed (Sourcery 21 + CodeRabbit 18 comments, all valid findings fixed) and merged to `main` at `ca20266bddce744bd436188b05b75ae6e8dedd57`; tag `v1.4.0` at the same commit; temporary workflows removed from `main` (`a6423ae1...`); workflows on `main` are `marketplace.yml` and `release.yml`.
- Previous version: v1.3.9 (run `51209231562`, tag `v1.3.9` at `cebb7d5`, 32 files / 335 tests; installer 2,762,542 bytes; MSI 3,600,384 bytes; landing `bfdce5a`).
- Browser checks ran in Chromium on a local production build (`npm run build`, `dist` served by `vite preview`), not on a hosted copy.
- Not checked on a real Windows PC: local video storage under `%APPDATA%\com.fullscreenclock.app\assets\` and `asset://` playback, desktop fullscreen screensaver windows across real displays, global `Ctrl+Alt+L` registration and per-monitor placement/reordering with a real second monitor. No local Rust toolchain was available; Rust tests and the Windows build ran in Release CI.

## Quality gates (1.4.0)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 35 files, 368 tests pass |
| `npm run build` | pass |
| Rust `cargo test --lib` (Release CI) | `Run Rust tests` succeeded (10 tests in source) |
| Frontend tests (Release CI) | `Run frontend tests` succeeded (35 files, 368 tests) |
| `node marketplace/scripts/validate.mjs --all` | 53 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |
| README top badge | tests badge 368 |
| Browser checks (Chromium, local production build) | video import/poster/playback/reload/reduced-motion/missing state; screensaver fullscreen/cursor/exit/hotkey; single vs preview multi-display Library and Settings; viewports 1600x900, 1366x700, 390x844 dark and light; 0 horizontal overflow |

## Quality gates (1.3.4)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 28 files, 290 tests pass |
| `npm run build` | pass |
| `node marketplace/scripts/validate.mjs --all` | 53 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |
| README top badge | GitHub Pages website badge kept; tests badge 290 |

## Quality gates (1.3.3)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 28 files, 290 tests pass |
| `npm run build` | pass |
| Rust `cargo test --lib` (Release CI) | 3 tests pass |
| `node marketplace/scripts/validate.mjs --all` | 53 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |
| README top badge | GitHub Pages website badge kept; tests badge 290 |

## Quality gates (1.3.5)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 29 files, 296 tests pass |
| `npm run build` | pass |
| Rust `cargo test --lib` (Release CI) | `Run Rust tests` step succeeded |
| `node marketplace/scripts/validate.mjs --all` | 53 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |
| README top badge | GitHub Pages website badge kept; tests badge 296 |

## Quality gates (1.3.8)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 31 files, 313 tests pass |
| `npm run build` | pass |
| Rust `cargo test --lib` (Release CI) | `Run Rust tests` step succeeded: 3 passed |
| Frontend tests (Release CI) | `Run frontend tests` step succeeded: 31 files, 313 tests passed; marketplace 25, accent-color 9, guard 4 |
| `node marketplace/scripts/validate.mjs --all` | 53 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |
| README top badge | GitHub Pages website badge kept; tests badge 313 |

## 1.3.9 changes

- **Older bot review triage (PRs #2, #4, #5, #6, #10, #11)**: 23 Sourcery inline comments reviewed; 16 valid fixed, 7 skipped as already fixed/no longer real. Full table in `engineering/quality-report.md` (Cycle 1.3.9).
  - PR #2: `goToSettings(section)` and `settings:<section>` reach the requested section in place and from another page; section remembered only when navigation is accepted.
  - PR #4: one-time `hour-cycle-inherit-installs` migration switches installed marketplace clocks (base + saved variants) from fixed 12h/24h to `inherit`; other edits kept; starter template uses `inherit`.
  - PR #5: `load_state` accepts extras-only saves; optimistic revision lock (`__state_revision`) rejects stale and revision-less snapshots; force save for recovery; same-window save serialization; cross-window three-way merge (`src/services/stateMerge.ts`); restore failure reports false.
  - PR #6: `guardOpenDesign` keeps same-design dirty draft; pending open requests numbered (`PendingOpenDesign { designId, seq }`) with handshake listener-before-take and retries; only the labelled clock closes, only after accept; confirm modal above clock; cancel keeps clock.
  - PR #10/#11: palette test scans only active/visible colours incl. empty image/video fallbacks, parses rgba/hsl/8-digit hex, rejects transparent and dormant colours.
- **PR #15 review**: Sourcery 12 inline comments triaged, all valid and fixed in commits `3171ec46` and `d1e4528b`; CodeRabbit 9 inline comments all fixed (2 already fixed before posting); CodeRabbit skipped re-review of later commits (<10 stars). Added helpers `src/services/pendingOpen.ts`, `src/services/stateMerge.ts`; new tests `tests/state-merge.test.ts`, plus regression/storage/backup/editor/theme-palettes/Rust tests.
- **Local checks**: `npx tsc --noEmit` pass; `npx vitest run` 32 files / 335 tests pass; `npm run build` pass; marketplace validator 53 valid; selftest pass; host-name scan clean. Rust tests (expected 7) only in Release CI (no local cargo).
- **Browser checks** (local production build, Chromium): Settings direct `settings:weather` switched to Weather while mounted, then Library → Settings opened General; cancelled dirty-draft navigation then sidebar Settings opened General; seeded 24h installed design + variant migrated to `inherit` keeping name/first element/marker, later explicit 12h kept; dirty same-design draft preserved through Present → Edit in Studio; dirty different design showed confirm dialog above retained clock (`.modal-backdrop` z 500 vs `.clock-mode` 400, `topIsInDialog=true`), Cancel kept clock mounted.

## 1.3.8 changes

- **Sourcery triage before release**: fetched all inline review comments from `sourcery-ai[bot]` on PRs #7 (6), #9 (6), #13 (7) and #14 (10) — 29 total — plus CodeRabbit summaries. CodeRabbit had no defects (#7 and #9 “Review failed (PR closed)”, #13 “review in progress”, #14 no summary). Judged against main: **28 valid and fixed, 1 already fixed on main (`origin === 'imported'` guard on uninstall), 0 rejected.** Full table with ids and evidence: `engineering/quality-report.md` (Cycle 1.3.8).
- **PR #7 fixes**: uninstall and reinstall replacement keep designs referenced by another install record; duplicate cleanup groups by ownership; `applyDesignRemap` rewrites history snapshots and saved clock-window design ids and the store keeps remapped history; adoption only reuses imported copies, searches staged `newDesigns`, and uses `uniqueName`; built-ins are never renamed.
- **PR #9 fixes**: narrow windows start collapsed and Expand shows the full 14.25rem sidebar (media rail overrides removed); brand truncates before the toggle; nav buttons have `aria-label`; `storage` listener syncs the preference across tabs; collapsed storage chip keeps `.dot`; `.page` scroll-behavior is `auto` under OS and in-app reduced motion.
- **PR #13 fixes**: `sanitizePreviewDesign` validates designs and strips remote image/video src; invalid plugin designs are skipped and invalid design packages rejected; `clearPreviews()` bumps a generation and clears the queue so in-flight results are dropped; error entries retry after 5 s; `MarketplacePreview` observes continuously and re-requests on status change; `syncMarketplace` clears previews whenever a catalog update succeeds.
- **PR #14 fixes**: `applyAccentChange` handles hex/rgb/hsl/hsla, shifts low-saturation chromatic colours, rewrites only colour-valued keys, and recolours variant elements/accent; Inspector sets `loop: looping`; `clock.css` lets `data-loop` control Rotate/Pulse/Float/Breathe, pauses background layers when `data-play="false"`, and keeps `.fsc-el` loops under reduced motion; `playing` reaches `AudioVizView` to stop its frame loop; loop test strengthened.
- **Utilities redesign**: `src/utilities/Utilities.tsx` now uses a `UtilCard` header (icon tile, title, short description, status badge), display panels, Timers and Schedule & conditions groups, a “New alarm” form panel and an empty state; `.util-*` styles in `src/styles/app.css` define gradient panels, hover lift/accent edge, focus ring, responsive 3/2/1 columns and reduced-motion overrides. All existing actions kept, including Weather refresh and `goToSettings('weather')`.
- **Browser checks** (local production build, Chromium): Utilities at 1600×900, 1366×700, 390×844 dark and 1600×900 light — 5 cards, 2 groups, 0 horizontal overflow at 390×844; Stopwatch ran 00:00.40 and paused/reset; Countdown 1 min ran and paused/reset; Pomodoro start/pause/reset; alarm added (1 row) and deleted (0 rows); Weather settings opened Settings on Weather. Sidebar at 900px: initial `app is-nav-collapsed`, after Expand `app `, width 228px, label visible, brand right 177.4 < toggle left 183.0; storage events collapsed/expanded; `scroll-behavior` `auto` with reduced motion, `smooth` otherwise; nav aria-labels present; collapsed storage dot visible. Screenshots `docs/screenshots/rel138-utilities-before-*.jpg`, `-after-*.jpg`, `-light-1600x900.jpg`.
- **Release**: version 1.3.8 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; main commit `08ddb9f`; run `51189638590` success; tag `v1.3.8` at `2038ac1`; assets and URLs checked. Landing `cee980c`; temporary workflows removed (`2038ac1`, `e940248`). Docs: CHANGELOG 1.3.8, `docs/WINDOWS.md` section and checklist items 20–24, README 1.3.8 verification and badge 313, engineering records updated.
- **Not done**: nothing ran on a real Windows PC; preview security/retry, accent variants/HSL, loop-off and audio pause paths were covered by unit/CSS/source tests, not clicked through in a browser.

## 1.3.7 changes

- **PR #13 (`21171fb`, merged after the 1.3.6 tag)**: live Marketplace previews and fixed search bar. New `src/marketplace/previews.ts` (session cache, at most 4 downloads at a time, `clearPreviews()`); `src/marketplace/Marketplace.tsx` has `MarketplacePreview` with `IntersectionObserver` lazy loading, plugin contents overlay (designs, components, shaders), inputs with `className="input"` and `clearPreviews()` on manual sync; `src/styles/app.css` has `.mkt-card` padding 0, `.mkt-card-body`, `.mkt-preview` 16:9, `.mkt-preview-badge`, `.mkt-preview-contents`.
- **PR #14 (`dedb46a`)**: `src/library/Library.tsx` `CardPreview` pauses `StageSurface` offscreen and while `.page.is-scrolling`; `.page` has `scroll-behavior: smooth`; imported card footer wraps (`flex-wrap: wrap`) with five action icons and display picker inside; new `src/editor/accent.ts` recolours element colours on accent change, wired to the Accent color field in `src/editor/Inspector.tsx`; `src/styles/clock.css` sets pulse/float/breathe/rotate to `infinite`; the reduced-motion block only shortens toasts. New `tests/accent-color.test.ts` (5 tests).
- **Confirmed on main before work**: all PR #13/#14 files were present on main (then head `662c70c`) and the fetched copies matched main by SHA-1: `previews.ts`, `Marketplace.tsx`, `app.css`, `Library.tsx`, `Inspector.tsx`, `accent.ts`, `clock.css`, `tests/accent-color.test.ts`. No source files needed restoring; no source code changed this cycle.
- **Browser checks** (local production build, Chromium, 1600×900 and 1366×700):
  - Marketplace Designs 1600×900: after scrolling to the end, 51 cards, 51 `.mkt-preview-stage`, 0 placeholders, 0 errors; 51 Design badges; all previews 312×175. At 1366×700 only visible cards mount (3 at first); after scrolling to the end all 5 flip previews loaded.
  - Search “flip”: 5 cards — Flip Studio Fern, Indigo, Lagoon, Rose and Flip Noir; accents green rgb(216,243,222), violet rgb(220,216,243), cyan rgb(216,239,243), pink rgb(243,216,230); screenshots at both sizes.
  - Plugins: Ambient Starter Kit design preview + “1 design · 1 component”; Neon Shaders “2 shaders” with names Neon Grid · Ink Flow (class `mkt-preview-placeholder is-plugin`, no shimmer). Installed tab: 0 cards, 0 inputs, 0 selects; 1 installed row.
  - Library 1366×700 and 1600×900: 13 cards, imported Aurora Grid last. 1366: card 342 px wide, 5 action buttons at 15–167 px, display picker at 203–327 px, all inside; card scrollWidth = clientWidth = 340; page and document overflow 0. 1600: card 311 px wide, actions 15–167, picker 172–295, inside. Footer `flex-wrap: wrap`.
  - Library scrolling: `.page` `scroll-behavior: smooth`; scrollTop samples 942 → 939 → 790 → 604 → 489 → 474 → 469 with no jump; `.page.is-scrolling` present during scroll; visible previews `data-play="false"` while scrolling, back to `true` after class cleared; offscreen cards paused (`data-play="false"`).
  - Accent color on preset Midnight: #FFB86B → #4FC3F7 changed seconds and glow rgb(255,184,107) → rgb(107,209,255) and rule tint rgba(255,184,107,0.55) → rgba(107,209,255,0.55); background gradient unchanged.
  - Pulse: Studio at 6.2 s infinite, transform scale 1.00155 → 1.03452 between samples; Present at 6.37 s scale 1.00009 → 1.05401. Float: Studio after 5.2 s translateY −11.37 → −4.47 px; Present after 5.28 s −5.88 → −11.99 px. All with `animation-iteration-count: infinite`, `data-loop="true"`, `data-play="true"`.
  - 14 screenshots `docs/screenshots/rel137-*.jpg`.
- **Release**: version 1.3.7 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (commit `47d4ab7`); run `51179910167` success; tag `v1.3.7`; assets and URLs checked. Landing site `gh-pages` commit `27c4481` with “New in 1.3.7”; temporary workflow removed (`e633b2b`).
- **Docs**: CHANGELOG 1.3.7 section; `docs/WINDOWS.md` sections “Marketplace previews, library and Studio fixes (1.3.7)” and “Windows smoke-test checklist for 1.3.6 and 1.3.7” plus manual checklist items 16–19; README and engineering records updated.
- **Not done**: nothing ran on a real Windows PC.

## 1.3.6 changes

- **PR #8 (`4ce4dfe`, merged 20:47:58Z on 2026-12-22)**: colour popover stays on screen and Marketplace tabs. Files: `src/components/ui.tsx` (`ColorField` with `btnRef`, `popRef`, `useLayoutEffect`, `pos`, `createPortal` to `document.body`), `src/styles/app.css` (`.colorfield-pop` fixed, z-index 400, clamped width/max-height, `overflow-y: auto`; `.mkt-tabs` rules), `src/marketplace/Marketplace.tsx` (`KindFilter = 'design' | 'plugin' | 'installed'`, three Segmented tabs with counts, no "all" kind filter, search/source filter hidden on Installed).
- **File-by-file check on main before work**: all three PR #8 items present; all matched `4ce4dfe` by SHA-1. Note: `4ce4dfe` is an ancestor of the 1.3.5 tag (`e314f34`) — PR #8 merged while 1.3.5 was being pushed, so the 1.3.5 tag already contained these files; 1.3.6 is the release that documents and announces them. Nothing needed a restore.
- **Unrelated PR #11 (`f853a9f`, merged 21:15:58Z during this cycle)**: added `tests/theme-palettes.test.ts` and nothing else; it failed on main for all seven families whose four palettes were identical (analog-classic, flip-studio, futuristic, luxury, midnight, minimal, terminal). Fixed the 28 themed submissions: each palette got one hue (fern green, lagoon cyan, indigo violet, rose pink) on background tint, clock, accents, dividers and settings, with matching descriptions; `marketplace/catalog.json` rebuilt (53 items); validator passes and the test passes.
- **CI fixes**: first release run `51171611533` failed `Run frontend tests` because `tests/regressions.test.ts` read source with literal LF and the Windows checkout uses CRLF; the helper now normalizes CRLF (commit `0dfd203`). Second run `51173018430` failed `tests/theme-palettes.test.ts`; fixed by the palette change (commit `360868f`). Third run `51175023898` succeeded.
- **Guard test** `tests/merged-code-guard.test.ts` extended to 4 tests: adds PR #8 markers (`createPortal`, refs, `.colorfield-pop`, `.mkt-tabs`, `KindFilter`, tab labels, no "all" kind) and checks `release.yml` runs `cargo test` then `npm test` before the build.
- **Browser checks** (local production build, Chromium):
  - Colour popover: 1600×900 — Background colour popover left 1346.4, top 544.9, right 1586.4, bottom 721.2 inside viewport; Minute colour near bottom (button 831.6–865.2) opened above at top 649.6, bottom 825.9, inside. 1366×700 — Background colour above (button top 505.3, popover 323.3–499.6); Minute colour above (button top 631.6, popover 449.6–625.9); both inside. 390×844 — Background colour below (136.4, 544.9 to 376.4, 721.2); Minute colour above (button top 775.6, popover 593.6–769.9, left 126.4, right 366.4); inside. Short 1366×160 — popover top 8, bottom 152, max-height 144px, scrollHeight 172 > clientHeight 142, `overflow-y: auto`, `scrollTop` set to 60 stops at 30. All popovers had position fixed, z-index 400, direct child of `body`.
  - Marketplace at 1600×900: tabs `Designs (51)`, `Plugins (2)`, `Installed (0)`; Designs had 51 cards, 51 Design badges, 0 Plugin badges, placeholder "Search designs…", source options All sources / Official Fullscreen Clock, search "Aurora" gave 5 design cards, source official kept 5, cleared restored 51; Plugins had 2 cards, 2 Plugin badges, 0 Design badges, placeholder "Search plugins…", search "Neon" gave 1 card (Neon Shaders); Installed had the installed section ("Nothing installed yet"), 0 cards, no search, no source filter; installing Aurora Grid raised the tab to `Installed (1)` and the Installed tab showed 1 row (Aurora Grid) with no cards, search or source filter.
  - At 390×844 the Studio side panels overlap; the popover opens above both panels and stays in the viewport.
- Version 1.3.6 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.6 section; landing site "New in 1.3.6"; `docs/WINDOWS.md` section "Colour picker and Marketplace tabs (1.3.6)" and checklist items 14–15; README and engineering records.

## 1.3.5 changes

- **PR #7 (`9a3c84a`, merged 20:44 UTC on 2026-12-22, after the 1.3.4 tag)**: duplicate cleanup. New `src/services/dedupe.ts` (`designFingerprint`, `baseNameKey`, `dedupeDesigns`, `applyDesignRemap`) and store wiring in `src/store/appStore.ts`; three new tests in `tests/marketplace.test.ts`.
- **File-by-file check on main before starting**: all present — `src-tauri/src/db.rs` had `state_extra`, `PRAGMA user_version = 2` and its three Rust tests; `src-tauri/src/commands/windows.rs` had `open_in_studio` (registered in `src-tauri/src/lib.rs`); `src/services/dedupe.ts` existed; `src/store/appStore.ts` imported and used `dedupeDesigns` and `applyDesignRemap`. No file needed a restore. The local working copy was behind main by PR #7 only; the three files PR #7 touched were taken from `9a3c84a` and matched main by SHA-1.
- **Duplicate cleanup**: on load, copies with the same base name (trailing number removed, lower case) and identical content fingerprint (all fields except id, name, createdAt, updatedAt, origin, presetKey) are merged. The kept copy is the one a marketplace install record points at, then a copy without a number suffix, then the oldest. Favorites, collections, default design, monitor assignments and install records are remapped to it. On install, an identical existing copy is adopted and its name restored.
- **Guard test** `tests/merged-code-guard.test.ts`: fails when `src/services/dedupe.ts`, its store wiring, the `state_extra` schema or the Rust tests are missing. Verified red/green by removing and restoring `src/services/dedupe.ts`. Docs and records in this cycle were pushed as an explicit file list, never as a whole-tree archive.
- **Browser check** (local production build, Chromium, 1600×900, synthetic old state): two identical copies (`Aurora Bokeh` = `design-market-a`, `Aurora Bokeh 2` = `design-market-b`), install record pointing at the first, favorite + collection + default design + monitor assignment on the duplicate. After reload: Library Favorites view showed one card `Aurora Bokeh` with the favorite star active, no `Aurora Bokeh 2`; saved state had one design `design-market-a`, favorites `["design-market-a"]`, monitor assignment `{"0": "design-market-a"}`, default design `design-market-a`, collection `["design-market-a"]`, install record `["design-market-a"]`. Screenshot `docs/screenshots/rel135-dedupe-library.jpg`.
- Version 1.3.5 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.5 section; landing site "New in 1.3.5"; `docs/WINDOWS.md` section "Duplicate cleanup on load (1.3.5)" and checklist item 13; README and engineering records.

## 1.3.4 changes

- **State persistence (PR #5, `a2f98a6`)**: desktop `save_state` / `load_state` keep every top-level state key not stored in its own table (marketplace installs and sources, plugin shaders, reusable components, version history, backup timestamp) in a new `state_extra` table (schema version 2). A 1.3.3 (v1) database migrates on open.
- **Edit in Studio (PR #6, `06e52cb`)**: clock window button calls `open_in_studio`; the shell raises the main window and emits `open-design` with the design id; the main window opens that design in Design Studio. Browser path marks the clock as leaving on purpose before leaving fullscreen so the view does not flip back.
- **Important**: at the start of this cycle, the 1.3.3 docs commit (`53f6a0e`, bootstrap tar of the local tree) had overwritten the files from PR #5 and #6 on `main`, so `main` no longer contained them. The exact file contents at `06e52cb` were restored (not rewritten): `src-tauri/src/db.rs`, `src-tauri/src/commands/windows.rs`, `src-tauri/src/lib.rs`, `src/app/App.tsx`, `src/clock-mode/ClockMode.tsx`, `src/services/desktop.ts`. One Rust test was added (migration from a full 1.3.3 database with a marketplace install record, close, reopen, load) and the Release workflow now runs `cargo test --manifest-path src-tauri/Cargo.toml --lib`.
- Version 1.3.4 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG section; landing site "New in 1.3.4"; `docs/WINDOWS.md` section "Saved state and Edit in Studio"; README and engineering records.
- Browser checks (local production build, Chromium): Library → Present → Edit in Studio and Studio → Go fullscreen → Edit in Studio both land in Design Studio with the same design (Minimal), not in Library. Screenshots `docs/screenshots/rel134-edit-from-library.jpg`, `docs/screenshots/rel134-edit-from-studio.jpg`.

## 1.3.3 changes

- Owner decisions applied: English 24-hour word wording drops "o'clock" and uses "It is fourteen oh five" / "It is quarter to twenty one" / "It is twenty one hundred" (12-hour wording unchanged); the English letter grid stays 12-hour only and keeps the phrase fallback in 24h; the Analog AM/PM indicator is now a three-way setting Auto / On / Off, default Auto (Auto shows the label only when the app hour cycle is 12h, so 24h is unchanged; On shows in both; Off never).
- Shipped together with the 12-hour renderer fixes from the previous cycle (Flip AM/PM card, Digital always AM/PM in 12h, World rows, Binary hour cycle, Word period chip, Sun arc, cycle-neutral "24H" preset labels).
- Version 1.3.3 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; `CHANGELOG.md` has a 1.3.3 section; landing site has "New in 1.3.3"; `docs/WINDOWS.md` records the decisions.
- Tests: 28 files / 290 tests pass (`tests/twelve-hour.test.tsx` updated for the new 24-hour wording and the Auto / On / Off analog states).
- Browser checks on the live catalog (53 items synced, 7 designs installed) plus one custom Sun arc design and two custom Analog designs at 1600×900 and 1366×700 in 12h and 24h: 40 screenshots `docs/screenshots/rel133-*.jpg`.

## Quality gates (cycle after 1.3.2)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 28 files, 290 tests pass |
| `npm run build` | pass |
| `node marketplace/scripts/validate.mjs --all` | 53 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |
| README top badge | GitHub Pages website badge kept; tests badge 290 |

## 12-hour mode in every renderer (cycle after 1.3.2)

- One rule: in 12-hour mode every view that shows a clock time shows an AM/PM cue; in 24-hour mode no view shows AM or PM.
- Digital: AM/PM always in 12h (old per-element toggle removed); Flip: new split-flap AM/PM card in 12h, 24h layout unchanged; World Clock rows: AM/PM in 12h, none in 24h, dates carry no time; Binary: Hour cycle App/24h/12h, encodes 1–12 in 12h, AM/PM label in 12h; Word: `mode` App/12h/24h, phrase adds AM/PM chip in 12h, 24h phrase uses 24-hour hour words, English grid falls back to phrase in 24h; Analog: always a 12h dial, optional "Show AM / PM indicator" (default off); Ambient Sun arc: sunrise/sunset follow the cycle.
- Presets and the 8 marketplace word clocks use `mode: "inherit"`; preset/marketplace "24H" static labels replaced with cycle-neutral text.
- Tests: 28 files / 290 tests (`tests/twelve-hour.test.tsx` added). Screenshots: `docs/screenshots/hourcycle-*.jpg` (35 files, 1600×900 and 1366×700, 12h and 24h). `docs/WINDOWS.md` has the renderer table and owner choices.

## Shipped in 1.3.2

- Version bump to 1.3.2 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`.
- Marketplace palette fixes (20 submission JSONs, 5 families × 4 palettes: studio, oled, retro, ambient, minimalist-white), Retro dark-ink bottom line, Ambient halo opacity 0.34, 12 description grammar fixes, rebuilt catalog (53 items).
- Stacked-click cycling on the Studio canvas (Alt+click or a second click on the same spot cycles overlapping elements; drag moves the selected element; single-element click unchanged). `src/editor/stackPick.ts`, `src/editor/Canvas.tsx`, `tests/stack-pick.test.ts`.
- Hour-cycle fix from PR #4: stock presets and marketplace designs use `"hourCycle": "inherit"` and follow Settings → Time → Hour cycle.
- `CHANGELOG.md` has a 1.3.2 section. Landing site has a "New in 1.3.2" section and version 1.3.2 text. `docs/WINDOWS.md` has a new section "Hour cycle and older designs" (older copied designs keep their stored switch; set it back per element in Studio → Inspector → Time → Hour cycle → App).
- Release workflow fix: the Publish step now uses `gh release create --verify-tag` when the tag already exists (the first 1.3.2 run failed at Publish because `--target` was passed while tag `v1.3.2` existed) and writes `publish.log`, saved to the `ci-log` branch on failure. Second run succeeded.

## Verified on live hosts this cycle

- Live catalog `marketplace/catalog.json` (generatedAt 2026-12-22T18:54:33Z): 53 items, 51 designs, 2 plugins.
- Fetched all 51 raw submission JSONs from the live host: 51/51 fetched, byte-identical (MD5) to the fixed local files.
- Palette distinctness from live JSONs: studio, oled, retro, ambient, minimalist-white each 4 distinct signatures of 4.
- Hour cycle on live designs: 45 `"hourCycle"` values, all `"inherit"`.
- Landing site live: "New in 1.3.2", "Click through stacked elements", "Hour cycle follows your setting" present; version 1.3.2 in three places.

## Verified in a real browser this cycle (local production build, Chromium)

- Marketplace → Sync catalog on the local production build fetched the live catalog: "53 items · updated just now".
- Installed Studio Rose and OLED Fern from the live catalog; local state held 2 designs with the live colours.
- Clock Mode at 1600×900: Studio Rose showed the rose accent rule and warm dark background; OLED Fern showed the green glowing word clock; text and dates inside the canvas. Screenshots `docs/screenshots/rel132-studio-rose.jpg`, `docs/screenshots/rel132-oled-fern.jpg`.

## Open gaps (Windows PC only)

- The installed 1.3.2 app was not opened on a real Windows PC.
- Marketplace sync and install inside the installed desktop webview (CSP fix) — unverified on Windows.
- Tray icon and menu, global shortcuts, native clock windows and multi-monitor placement.
- Restore of saved clock windows at launch, sleep/resume handling.
- Updater UI (Settings → About → Check for updates) receiving 1.3.2 from `latest.json`.
- Installed-app screensaver, real microphone input for audio visualizers, Studio → History restore in a browser.
- The 1.3.2 installers are still not code-signed; SmartScreen shows a warning.
