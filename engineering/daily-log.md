# Daily log

## 2026-12-22 — cycle 1.3.5 (ship PR #7 duplicate cleanup)

All times UTC.

- File-by-file check of `main` before touching anything, all present: `src-tauri/src/db.rs` has the `state_extra` table, `PRAGMA user_version = 2` and its three Rust tests (`whole_state_keeps_marketplace_and_other_extras`, `migration_adds_state_extra_to_an_existing_v1_database`, `migration_from_1_3_3_database_keeps_marketplace_record_across_restart`); `src-tauri/src/commands/windows.rs` has `open_in_studio` (registered in `src-tauri/src/lib.rs`); `src/services/dedupe.ts` exists; `src/store/appStore.ts` imports and uses `dedupeDesigns` and `applyDesignRemap`. Nothing needed restoring. PR #7 merged as `9a3c84a` at 20:44 UTC (20:44:02Z), after the 1.3.4 tag. The local copy lagged main by PR #7 only; its three touched files were fetched from `9a3c84a` and matched main by SHA-1.
- Read PR #7: `src/services/dedupe.ts` (new), `src/store/appStore.ts` (load-time dedupe + remap, adopt-on-install), `tests/marketplace.test.ts` (three new tests). No production code changes this cycle.
- Added guard test `tests/merged-code-guard.test.ts` (3 tests): checks `dedupe.ts` exists and exports the four functions, the store imports and calls them, `db.rs` keeps `state_extra`, `PRAGMA user_version = 2` and the three Rust tests, `windows.rs`/`lib.rs` keep `open_in_studio`, and `release.yml` runs `cargo test` before the build. Removed `src/services/dedupe.ts`, ran the guard test: exit 1 with "src/services/dedupe.ts is missing". Restored the file: 3 passed. Full suite: 29 files, 296 tests pass.
- Version 1.3.5 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.5 section; `docs/WINDOWS.md` got "Duplicate cleanup on load (1.3.5)" and checklist item 13.
- Pushed only the changed files (explicit list: guard test, three version files, CHANGELOG, docs/WINDOWS.md, screenshot) through a temporary workflow whose tar had those 7 paths only (commit `5392ea6`, temp workflow removed in `e314f34`). No source file from an old local tree was uploaded.
- Browser check, local production build, Chromium 1600×900. Synthetic old state (`fsc.state.v1`): `design-market-a` "Aurora Bokeh", `design-market-b` "Aurora Bokeh 2" (identical content), marketplace install record `aurora-bokeh` → `["design-market-a"]`, favorite `["design-market-b"]`, collection `["design-market-b"]`, default design and monitor assignment `"0"` on `design-market-b`. After reload: Library Favorites view showed 1 card "Aurora Bokeh", favorite star active, no "Aurora Bokeh 2"; saved state showed designs only `design-market-a` "Aurora Bokeh", favorites `["design-market-a"]`, assignment `{"0":"design-market-a"}`, default `design-market-a`, collection and install record `["design-market-a"]`. Screenshot `docs/screenshots/rel135-dedupe-library.jpg`.
- Dispatched `release.yml` on `main` (run `51166543591`); completed with success, `Run Rust tests` succeeded, `Build app and installers` succeeded, `Publish release` succeeded. Release `v1.3.5` at commit `e314f34`, latest, not draft, not pre-release; installer 2,752,913 bytes, MSI 3,596,288 bytes, both `.sig`, `latest.json`. Verified `latest.json` version 1.3.5, installer HTTP 206, MSI HTTP 200, release page HTTP 200, tag `v1.3.5`.
- Landing site: `gh-pages` commit `8339624`, "New in 1.3.5" section with two cards (duplicates merge into one; reinstall reuses existing copy), nav link, hero/feature/download version text. Live page checked. Temporary workflow created (`10ebf5d`) and removed (`e6ff5af`).
- README and engineering records updated. Checks: `tsc --noEmit` pass; 29 files / 296 tests pass; `npm run build` pass; Rust tests step passed in Release CI; validator 53 valid; self-test pass; host-name scan clean; README website badge kept, tests badge 296.
- Not done: nothing ran on a real Windows PC.

## 2026-12-22 — cycle 1.3.4 (ship merged PR #5 and PR #6)

All times UTC.

- Start of cycle: found that the 1.3.3 docs push (`53f6a0e`, bootstrap tar of the local tree) had overwritten the files from `a2f98a6` (PR #5) and `06e52cb` (PR #6) on `main`, so `main` no longer had `state_extra` or `open_in_studio`. Restored the exact file contents from commit `06e52cb` without rewriting them: `src-tauri/src/db.rs`, `src-tauri/src/commands/windows.rs`, `src-tauri/src/lib.rs`, `src/app/App.tsx`, `src/clock-mode/ClockMode.tsx`, `src/services/desktop.ts`. Verified all six contain the PR changes before shipping.
- Added verification, no production code changes: one Rust test `migration_from_1_3_3_database_keeps_marketplace_record_across_restart` in `src-tauri/src/db.rs` builds the full 1.3.3 schema (all v1 tables, `user_version = 1`), opens it, checks it migrates to version 2 with rows intact, saves a state with a marketplace install record, closes, reopens and loads it back. Added a "Run Rust tests" step (`cargo test --manifest-path src-tauri/Cargo.toml --lib -- --nocapture`) to `.github/workflows/release.yml`.
- Version bumped to 1.3.4 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.4 section; `docs/WINDOWS.md` gained "Saved state and Edit in Studio", `open_in_studio` in the command list, `open-design` in the event list, and Windows checklist items 11 and 12.
- Pushed code, tests, docs and screenshots through a temporary bootstrap workflow (commit `e96f5e2`, bootstrap removed in `fc48bd1`). Dispatched `release.yml` on `main` (run `51163032556`); completed with success. Log check: `Run Rust tests` succeeded — 3 tests passed, 0 failed:
  - `db::tests::whole_state_keeps_marketplace_and_other_extras ... ok`
  - `db::tests::migration_from_1_3_3_database_keeps_marketplace_record_across_restart ... ok`
  - `db::tests::migration_adds_state_extra_to_an_existing_v1_database ... ok`
- Release `v1.3.4` at commit `fc48bd1`, marked latest, not draft, not pre-release; assets installer 2,752,876 bytes, MSI 3,592,192 bytes, both `.sig`, `latest.json`. Verified: `releases/latest` → `v1.3.4`; `latest.json` reports version 1.3.4; installer URL answers HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200.
- Browser checks on the local production build (Chromium, `vite preview`): Library → Present → Edit in Studio: fullscreen true in clock, after click fullscreen false, clock closed, active nav "Design Studio", Studio design name field "Minimal", not Library. Studio → Go fullscreen → Edit in Studio: same result, Studio with "Minimal", not Library. Screenshots `docs/screenshots/rel134-edit-from-library.jpg`, `docs/screenshots/rel134-edit-from-studio.jpg`.
- Landing site: temporary workflow pushed `gh-pages` commit `96149dc` with "New in 1.3.4" section (two cards: installs and parts survive restarts; Edit in Studio opens that design), nav link and version 1.3.4 in hero, feature and download copy; live page checked; temporary workflow removed (`75ad3b8`).
- README and engineering records updated. Checks: `tsc --noEmit` pass; 28 files / 290 tests pass; `npm run build` pass; Rust tests 3 passed in Release CI; validator 53 valid; self-test pass; repo-wide host-name scan clean; README website badge kept, tests badge 290.
- Not done: nothing was run on a real Windows PC.

## 2026-12-22 — cycle 1.3.3 (owner decisions + release)

All times UTC.

- Owner decisions applied:
  - English 24-hour Word Clock wording: exact hours use "hundred" ("It is fourteen hundred", "It is twenty one hundred"), 5 minutes past uses "oh five" ("It is fourteen oh five"), other minutes keep "past"/"to" with 24-hour hour words ("It is ten past fourteen", "It is quarter to twenty one"). 12-hour wording unchanged.
  - English letter grid stays 12-hour only with the phrase fallback in 24h.
  - Analog AM/PM indicator is a three-way segmented setting Auto / On / Off (default Auto) in Inspector → Dial. Auto shows the label only when the app hour cycle is 12h; On shows it in both cycles; Off never shows it. Legacy `showPeriod: true` from the previous cycle maps to On. Defaults and the Analog Classic preset store `periodIndicator: 'auto'`.
- Version bumped to 1.3.3 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Added CHANGELOG 1.3.3 section. Updated `docs/WINDOWS.md` (analog row, how-to-tell text, "Decisions taken in 1.3.3").
- Pushed code, tests, docs and 40 screenshots through a temporary bootstrap workflow (commit `2a6c896`, bootstrap removed in `3a2da4e`). Dispatched `release.yml` on `main` (run `51159364921`); completed with success. Release `v1.3.3` created at `3a2da4e`, marked latest, not draft, not pre-release; assets installer 2,750,356 bytes, MSI 3,592,192 bytes, both `.sig`, `latest.json`.
- Verified after publish: `releases/latest` → `v1.3.3`; `latest.json` reports 1.3.3; installer URL answers HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200.
- Landing site: temporary workflow edited `gh-pages` index.html (new "New in 1.3.3" section with three cards, nav link, version 1.3.3 in hero, feature and download copy); pushed commit `608a2cc`; live raw page shows "New in 1.3.3" twice and version 1.3.3 three times; temporary workflow removed (`c5c5819`).
- Local production build (Chromium, `vite preview`): cleared state, synced the live catalog (53 items · updated just now), installed 7 live designs (Minimal Fern, Flip Studio Fern, Futuristic Lagoon, Analog Classic Fern, Terminal Fern, Ambient Fern, OLED Fern) plus custom Analog On/Off and Sun arc designs. Clock Mode checked at 1600×900 and 1366×700 in 12h and 24h: DOM checks found zero period elements in every 24h view, the letter grid lit only the real half-day's letters in 12h ("IT IS PM TEN PAST THREE"), fell back to the phrase in 24h ("It is quarter past fifteen"), Analog Auto showed "PM" in 12h and nothing in 24h, On showed "PM" in both, Off showed nothing; no element overflowed the viewport. 40 screenshots `docs/screenshots/rel133-*.jpg`.
- Checks: `tsc --noEmit` pass; 28 files / 290 tests pass; `npm run build` pass; validator 53 valid; self-test pass; repo-wide scan for internal host names clean; README website badge kept, tests badge 290.
- Not done: nothing was run on a real Windows PC.

## 2026-12-22 — cycle after 1.3.2 (12-hour mode in every clock renderer)

All times UTC.

- Audited every clock renderer at App hour cycle 12h and 24h: Digital, Flip, World/Timezone rows, Analog, Word phrase, Word English letter grid, Binary, and Ambient widgets (Sun arc / Moon phase / Calendar month). Utility and progress views show no clock time.
- Defects fixed:
  - Flip Clock rendered nothing where its AM/PM label should be (`FlipClock.tsx` had a placeholder that always returned null). It now renders a split-flap AM/PM card at the end of the row in 12h (same card/flap colours and hinge line, sized to the digits); 24h output is unchanged and has no extra card.
  - Digital Clock only showed AM/PM when the old per-element `ampm` toggle was on (default off in older elements such as Studio Rose). AM/PM is now always shown in 12h, never in 24h; the Inspector toggle was removed and defaults set `ampm: true`.
  - Word Clock ignored the app hour cycle (`mode` was an element-only 12h/24h value, default 12h, and the mode control was hidden for English). `mode` now accepts App (`inherit`), 12h and 24h and defaults to App; stock presets and the 8 marketplace word clocks (Ambient, OLED families) store `inherit`. Phrase view adds a small AM/PM chip in 12h and none in 24h. The English letter grid is a 12h matrix; in 24h effective mode it falls back to the phrase. English 24h phrases now use 24-hour hour words; the 24h hour-word helper was fixed for teens (10–19 returned only the ones word) and the previous bug where 24h word time used the 12h hour was fixed for all languages.
  - Binary Clock ignored the hour cycle and always encoded 0–23. It now has an Hour cycle control (App / 24h / 12h, default App), encodes 1–12 in 12h and 0–23 in 24h, and shows an AM/PM label in 12h only.
  - Analog Clock has no AM/PM by nature. Added optional Inspector → Dial toggle "Show AM / PM indicator" (default off) that draws a small AM/PM label under the pivot; stock Analog Classic is unchanged. Documented how to tell morning from afternoon without it.
  - World Clock rows already showed AM/PM in 12h and none in 24h; added an aria-label with the period and a styling rule. Date lines under clocks hold only the date (checked in markup and docs).
  - Static "24H" preset labels in Midnight ("LOCAL TIME · 24H") and Terminal ("24H · LOCAL NODE") contradicted 12h mode; changed to "LOCAL TIME" and "LOCAL NODE" in the presets and their 8 marketplace files.
- Tests: new `tests/twelve-hour.test.tsx` (12 tests) covers tokens, binary encoding for BCD/Binary 5, word phrases in 12h/24h and de, grid AM/PM lighting, and server-rendered markup of Digital, Flip, World Clock, Binary, Word (phrase/grid/de, explicit override), Analog indicator on/off, Sun arc times; `tests/hour-cycle.test.ts` now also asserts word-clock `mode: inherit` and binary-clock `hourCycle: inherit`; `vite.config.ts` test include accepts `.tsx`. Suite: 28 files / 290 tests.
- Browser checks on the local production build (Chromium, `vite preview`), Clock Mode at 1600×900 and 1366×700, app hour cycle 12h and 24h: Digital (Minimal, Midnight, Terminal), Flip (Flip Studio), World rows (Futuristic), Analog (Analog Classic, plus a design with the indicator on), Word phrase (Ambient), Word grid (OLED), Binary (Terminal), Sun arc widget. In 12h every clock view showed an AM/PM cue (OLED lit only the PM cells: IT IS, PM, THREE, OCLOCK at 02:55; grid at 02:51 lit only P and M), in 24h none did, and no element overflowed the viewport. Word grid in 24h spoke "IT IS FIVE TO FIFTEEN" with no period. Sun arc: `5:55 AM` / `6:02 PM` in 12h, `05:55` / `18:02` in 24h. 35 screenshots: `docs/screenshots/hourcycle-*.jpg`.
- Docs: `docs/WINDOWS.md` "Hour cycle and older designs" now includes a per-renderer 12h/24h table, analog/word limitations and owner choices; README test badge/count 290 and a verification bullet; engineering records updated.
- Not done: no version bump or release this cycle. Nothing was run on a real Windows PC.

## 2026-12-22 — cycle 1.3.2 (patch release)

All times UTC.

- Bumped version to 1.3.2 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Added the 1.3.2 section to `CHANGELOG.md` (palette fixes, stacked-click cycling, hour-cycle fix, note on older designs). Added section "Hour cycle and older designs" to `docs/WINDOWS.md`.
- Pushed the version and docs through a temporary bootstrap workflow (commit `f6c014f` on `main`) and created tag `v1.3.2` on that commit. Tag push made by `GITHUB_TOKEN` does not start other workflows, so the Release workflow was dispatched on `v1.3.2`.
- First Release run `51147942676`: build step succeeded, "Publish release" step failed and created no release. Cause: `gh release create v1.3.2 --target <sha>` while tag `v1.3.2` already existed. Fixed `.github/workflows/release.yml` (commit `d2e4b29`): use `gh release create --verify-tag` when the tag exists, keep `--target` only for a new tag; publish step now writes `publish.log` and the failure step saves `publish-error.txt` to `ci-log`.
- Dispatched Release workflow on `main` (run `51150078339`). Completed with success at 19:35. Release v1.3.2 published with installer (2,749,083 bytes), MSI (3,592,192 bytes), both `.sig` files and `latest.json`.
- Verified after publish: `releases/latest` → tag `v1.3.2`, not draft, not pre-release; `latest.json` HTTP 200 with `"version": "1.3.2"`; installer URL from `latest.json` HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200.
- Live catalog check (live host, not local files): catalog 53 items, 51 designs. Fetched all 51 raw submission JSONs from the live host: 51/51 fetched and byte-identical to local fixed files. Palette signatures: studio 4/4, oled 4/4, retro 4/4, ambient 4/4, minimalist-white 4/4 distinct. Hour cycle: 45 `"hourCycle"` values across the 51 designs, all `"inherit"`.
- Local production build (`npm run build`, `dist` served by `vite preview`, Chromium): Marketplace → Sync catalog fetched the live catalog ("53 items · updated just now"); installed Studio Rose and OLED Fern from it. Clock Mode at 1600×900 showed corrected colours for both (rose accent rule and warm dark background on Studio Rose; green glowing word clock on OLED Fern). Screenshots `docs/screenshots/rel132-studio-rose.jpg`, `docs/screenshots/rel132-oled-fern.jpg`.
- Landing site: edited `index.html` on `gh-pages` (New in 1.3.2 section with three cards: market palettes fixed, click through stacked elements, hour cycle follows your setting; nav, hero, feature and download copy at version 1.3.2). First temporary workflow run failed because the archive contained the file under the wrong name; fixed archive, pushed `gh-pages` commit `c2541a5` (temporary workflow removed). Live page shows the new section and version 1.3.2.
- README updated: release bullet at v1.3.2, verification bullets for the live catalog, local build sync and landing site. Engineering records updated.
- Checks: `tsc --noEmit` pass; 27 files / 278 tests pass; `npm run build` pass; validator 53 valid; self-test pass; repo-wide search for internal host names clean.
- Not done: nothing was run on a real Windows PC. Installed app, Marketplace sync in the desktop webview, tray, native clock windows, restore, sleep/resume and updater UI stay on the Windows checklist.

## 2026-12-22 — cycle after 1.3.1 (marketplace design review + stacked canvas clicks)

All times UTC.

- Synced with remote `main` mid-cycle: it had moved to `f5ac185` (PR #4, hour cycle follows the app setting; design JSONs use `"hourCycle": "inherit"`, `src/presets/index.ts`, `tests/hour-cycle.test.ts`) and `041ca7f` (house-rule test fragment pattern). Took the remote `src/presets/index.ts` and `tests/hour-cycle.test.ts`; normalised all local design JSONs to `"hourCycle": "inherit"` so the remote fix is preserved under the local palette edits.
- Marketplace themed designs review (53-item catalog, 48 themed from PR #3 `d98b6b5`):
  - Local production build served by `vite preview`; Marketplace → Sync official catalog loaded 53 items; installed 12 designs across families. Viewed each in Clock Mode at 1600×900. Layout, legibility, canvas bounds, glow and shadow were acceptable on all.
  - Defect: in five families the four palettes (fern, lagoon, indigo, rose) had the same colour signature. `studio` and `oled` were identical in all four palettes; `retro`, `ambient` and `minimalist-white` differed only on one near-invisible element.
  - Fixed the palettes in 20 JSON files (`fc-{studio,oled,retro,ambient,minimalist-white}-{fern,lagoon,indigo,rose}.json`). Re-viewed via 2×2 contact sheets per family and Clock Mode screenshots.
  - Follow-up tweaks: Retro bottom line "OUTRUN · MMXXVI" → `rgba(22,10,54,0.82)`; Ambient halo opacity 0.2 → 0.34. Both re-checked in screenshots.
  - Grammar: "in a indigo" → "in an indigo" in 12 descriptions. Rebuilt `marketplace/catalog.json` (53 items).
  - No family was removed.
- Studio canvas stacked-element cycling:
  - Added `src/editor/stackPick.ts` (`pointInElement`, `elementsAtPoint` topmost-first, `nextStackElement` with wrap).
  - Reworked the pointer-down logic in `src/editor/Canvas.tsx`: Alt+click cycles immediately, topmost first; a second click on the same spot without movement cycles on pointer-up; a press-and-drag keeps moving the selected element; a plain click on a single element behaves as before.
  - Added `tests/stack-pick.test.ts` (7 tests). Documented in `docs/CREATIVE.md`.
  - Browser check on the local production build: opened Minimal Fern in Studio, added a Shape over the clock centre. Plain clicks selected Shape → Main clock → Shape; Alt+click cycled Main clock → Shape → Main clock; click then drag from the same spot moved the clock (left 510 → 750 logical px) and did not cycle; empty-canvas click cleared selection and the next click took the topmost element. Screenshot `docs/screenshots/studio-stack-altclick.jpg`. An early version cycled on pointer-down and moved the wrong element when a drag began on the selected element; the browser check caught this and the logic was moved to pointer-up.
- Checks: `tsc --noEmit` pass; 27 files / 278 tests pass; `npm run build` pass; validator 53 valid; catalog 53 items; validator self-test pass.
- README updated: Studio line, verification bullets, test count/badge 278, website badge kept. Engineering records updated.
- Pushed to `main` in commit `4cfa024`, then removed the temporary workflow (`21cd929`). Remote check: 51 design files, catalog 53 items, screenshots present, no internal host names.

## 2026-12-22 — cycle 1.3.1 (owner-reported defects + release)

All times UTC.

- Synced the workspace to remote `main`, which already held PR #1 (`462f9fe`, Presets tab hook order) and PR #2 (`d80a7f3`, `goToSettings` navigation). Kept both unchanged.
- Marketplace scroll: `src/marketplace/Marketplace.tsx` returned a fragment with `.page-head` and `.mkt-layout` as siblings under `.main`, so no element scrolled. Wrapped the content in `<div className="page">`, the same container Library, Studio and Settings use.
- Windows CSP: `src-tauri/tauri.conf.json` `connect-src` changed from `'self' ipc: http://ipc.localhost https://api.open-meteo.com` to also allow `https://raw.githubusercontent.com`, `https://api.github.com` and `https:`. Reason: the webview blocked the official catalog host and third-party HTTPS catalogs, so the installed app showed "Could not reach the server". The rest of the policy is unchanged. Added "Network access and CSP" to `docs/WINDOWS.md` and a note to `docs/MARKETPLACE.md`.
- Version bumped to 1.3.1 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Added `CHANGELOG.md`; README links it.
- Tests added: `tests/regressions.test.ts` and `tests/house-rules.test.ts`. House rule: no internal host name in repo, docs, app copy.
- Checks: `tsc --noEmit` pass; 25 files / 267 tests pass; `npm run build` pass; marketplace validator and self-test pass.
- Browser checks on the local production build: Presets tab, Weather settings, Marketplace scroll at three viewports, catalog sync (5 items), backup recovery.
- Release v1.3.1 published (run on `b0090ff`, completed 18:42). Verified `latest.json` HTTP 200 (1.3.1), installer HTTP 206, MSI HTTP 200, release marked latest. Pages landing site updated to 1.3.1.
