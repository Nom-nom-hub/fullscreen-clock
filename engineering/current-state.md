# Current state

Updated: 2026-12-22 (UTC), cycle 1.3.4 release

## Release and repository

- Latest published version: **v1.3.4**. Release workflow run `51163032556` on `windows-latest` completed with success and published tag `v1.3.4` (commit `fc48bd1`), marked latest, not draft, not pre-release. The run executed `cargo test`: 3 Rust tests passed.
- Release assets: `Fullscreen.Clock_1.3.4_x64-setup.exe` (2,752,876 bytes), its `.sig`, `Fullscreen.Clock_1.3.4_x64_en-US.msi` (3,592,192 bytes), its `.sig`, and `latest.json`.
- Checked after publish: `releases/latest` → `v1.3.4` (not draft, not pre-release); `releases/latest/download/latest.json` → `"version": "1.3.4"`; installer URL answers HTTP 206 to a range request (1024 bytes); MSI URL HTTP 200 (3,592,192 bytes); release page HTTP 200.
- Public site: https://nom-nom-hub.github.io/fullscreen-clock/ (`gh-pages` commit `96149dc`), live page shows "New in 1.3.4" and version 1.3.4.
- Previous version: v1.3.3 (run `51159364921`, tag `3a2da4e`).
- Release 1.3.2 facts (for the record): run `51150078339`, tag `f6c014f`, release built from `d2e4b29`, assets installer 2,749,083 bytes / MSI 3,592,192 bytes, landing page `c2541a5`. Release workflow run `51150078339` on `windows-latest` completed with success at 19:35 UTC and published tag `v1.3.2`, marked latest, not draft, not pre-release.
- Release assets: `Fullscreen.Clock_1.3.2_x64-setup.exe` (2,749,083 bytes), its `.sig`, `Fullscreen.Clock_1.3.2_x64_en-US.msi` (3,592,192 bytes), its `.sig`, and `latest.json`.
- Checked after publish: `releases/latest` → `v1.3.2` (not draft, not pre-release); `releases/latest/download/latest.json` → HTTP 200, `"version": "1.3.2"`; installer URL from `latest.json` → HTTP 206 to a range request (1024 bytes); MSI URL → HTTP 200; release page → HTTP 200.
- Tag `v1.3.2` points to commit `f6c014f` (version bump, changelog, Windows note). The release was built from `main` commit `d2e4b29` (same app code, with the corrected release workflow).
- Public site: https://nom-nom-hub.github.io/fullscreen-clock/ (GitHub Pages, `gh-pages` branch commit `c2541a5`), live page shows "New in 1.3.2" section and version 1.3.2.
- Previous version: v1.3.1.
- Browser checks ran in Chromium on a local production build (`npm run build`, `dist` served locally by `vite preview`), not on a hosted copy.

## Quality gates (last run this cycle)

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
