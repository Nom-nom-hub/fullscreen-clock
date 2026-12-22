# Quality report

## Cycle 1.3.5 — release verification (2026-12-22 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, release v1.3.5, GitHub Pages landing site, local production build (Chromium).

### File-by-file check on main before work

| Item | Found |
| --- | --- |
| `src-tauri/src/db.rs` | `CREATE TABLE IF NOT EXISTS state_extra`, `PRAGMA user_version = 2`, three Rust tests present |
| `src-tauri/src/commands/windows.rs` | `pub fn open_in_studio`, registered in `src-tauri/src/lib.rs` |
| `src/services/dedupe.ts` | exists, exports `designFingerprint`, `baseNameKey`, `dedupeDesigns`, `applyDesignRemap` |
| `src/store/appStore.ts` | imports and uses `dedupeDesigns` and `applyDesignRemap` |

Nothing needed restoring. PR #7 is `9a3c84a`.

### Release 1.3.5

| Check | Result |
| --- | --- |
| Version | 1.3.5 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.5 section |
| Tag | `v1.3.5` at commit `e314f34` |
| Release workflow | Run `51166543591` on `windows-latest` completed with success; `Run Rust tests`, `Build app and installers` and `Publish release` succeeded |
| Latest | `releases/latest` → `v1.3.5`, not draft, not pre-release |
| Assets | Installer 2,752,913 bytes + `.sig`, MSI 3,596,288 bytes + `.sig`, `latest.json` |
| `latest.json` | names version 1.3.5; installer URL answers HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200 |

### Duplicate cleanup check

Synthetic old state in `fsc.state.v1`: two identical copies of a marketplace design — `design-market-a` "Aurora Bokeh" and `design-market-b` "Aurora Bokeh 2" — with the marketplace install record `aurora-bokeh` pointing at `design-market-a`, and a favorite, collection entry, default design and monitor assignment `"0"` on `design-market-b`.

After reload in the local production build (Chromium, 1600×900):

| Item | Before reload | After reload |
| --- | --- | --- |
| Library imported designs | two copies | one: `design-market-a` "Aurora Bokeh" |
| Favorites view | — | 1 card "Aurora Bokeh", favorite star active, no "Aurora Bokeh 2" |
| `favorites` | `["design-market-b"]` | `["design-market-a"]` |
| `settings.monitors.assignments` | `{"0":"design-market-b"}` | `{"0":"design-market-a"}` |
| `settings.defaultDesignId` | `design-market-b` | `design-market-a` |
| collection `designIds` | `["design-market-b"]` | `["design-market-a"]` |
| install record `designIds` | `["design-market-a"]` | `["design-market-a"]` |

Screenshot `docs/screenshots/rel135-dedupe-library.jpg`. Unit tests in `tests/marketplace.test.ts` cover load-time merge/remap, adopt-on-install, and leaving different designs with the same base name alone.

### Guard test

`tests/merged-code-guard.test.ts`: 3 tests. With `src/services/dedupe.ts` removed, the suite failed (`src/services/dedupe.ts is missing`); with the file restored, 3 passed. Also checks the store wiring, `state_extra` schema, `PRAGMA user_version = 2`, the three Rust test names, `open_in_studio`, and that `release.yml` runs `cargo test` before the build.

### Docs and site

- Landing site `gh-pages` commit `8339624`: "New in 1.3.5" section with two cards (duplicate designs merge into one; reinstalling reuses the existing copy), nav link, version 1.3.5 in hero, feature and download copy. Live page checked.
- `CHANGELOG.md`: 1.3.5 section. `docs/WINDOWS.md`: "Duplicate cleanup on load (1.3.5)" and checklist item 13. README: 1.3.5 verification bullet, tests badge 296, website badge kept. Engineering records updated. Docs and records pushed as an explicit file list, never a whole-tree archive.

Checks: `tsc --noEmit` pass, `vitest run` 29 files / 296 tests pass, `npm run build` pass, Rust tests step passed (CI), marketplace validator pass (53 submissions), validator self-test pass, repo-wide search for internal host names clean.

Not verified (Windows PC only): installed 1.3.5 app updating a real older library with duplicate copies; migration of a real 1.3.3 install; `open_in_studio` across real clock windows; updater receiving 1.3.5; tray, shortcuts, native clock windows, multi-monitor, sleep/resume; real microphone input.

## Cycle 1.3.4 — release verification (2026-12-22 UTC)


Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, release v1.3.4, GitHub Pages landing site, local production build (Chromium).

### Release 1.3.4

| Check | Result |
| --- | --- |
| Version | 1.3.4 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.4 section |
| Tag | `v1.3.4` at commit `fc48bd1` |
| Release workflow | Run `51163032556` on `windows-latest` completed with success; `Run Rust tests` step succeeded before the build |
| Latest | `releases/latest` → `v1.3.4`, not draft, not pre-release |
| Assets | Installer 2,752,876 bytes + `.sig`, MSI 3,592,192 bytes + `.sig`, `latest.json` |
| `latest.json` | names version 1.3.4; installer URL answers HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200 |

### Fix 1: state survives restart and update (PR #5)

- Restored exact files from `a2f98a6` / `06e52cb` after finding that the 1.3.3 docs push had reverted them on `main`.
- `cargo test` in Release CI: 3 passed, 0 failed (from the run log):
  - `whole_state_keeps_marketplace_and_other_extras ... ok`
  - `migration_from_1_3_3_database_keeps_marketplace_record_across_restart ... ok` (added this cycle; full 1.3.3 schema → open migrates to user_version 2 → save with marketplace install record → close → reopen → load)
  - `migration_adds_state_extra_to_an_existing_v1_database ... ok`
- No local Rust toolchain was available on the Linux VM; the tests ran on the Windows runner in CI.

### Fix 2: Edit in Studio (PR #6)

- Rust side compiles: the Release workflow built and published `v1.3.4`.
- Browser checks (local production build, Chromium, 1600×900):
  - Library → Present (Minimal): clock mode with `document.fullscreenElement` true. Click Edit in Studio: fullscreen false, clock closed, active nav "Design Studio", Studio root present, design name field "Minimal", Library not shown.
  - Studio → Go fullscreen (Minimal): fullscreen true. Click Edit in Studio: fullscreen false, clock closed, active nav "Design Studio", Studio root present, name "Minimal", Library not shown.
- Screenshots `docs/screenshots/rel134-edit-from-library.jpg`, `docs/screenshots/rel134-edit-from-studio.jpg`.

### Docs and site

- Landing site `gh-pages` commit `96149dc`: "New in 1.3.4" section with two cards, nav link, version 1.3.4 in hero, feature and download copy.
- `CHANGELOG.md`: 1.3.4 section. `docs/WINDOWS.md`: "Saved state and Edit in Studio", `open_in_studio`, `open-design`, checklist items 11 and 12. README: 1.3.4 verification bullet, tests badge 290, website badge kept. Engineering records updated.

Checks: `tsc --noEmit` pass, `vitest run` 28 files / 290 tests pass, `npm run build` pass, Rust tests 3 pass (CI), marketplace validator pass (53 submissions), validator self-test pass, repo-wide search for internal host names clean.

Not verified (Windows PC only): installed 1.3.4 app, migration of a real 1.3.3 install, `open_in_studio` across real clock windows, updater receiving 1.3.4, tray, shortcuts, native clock windows, multi-monitor, sleep/resume; real microphone input.

## Cycle 1.3.3 — release verification (2026-12-22 UTC)


Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, release v1.3.3, GitHub Pages landing site, local production build (Chromium) at 1600×900 and 1366×700 using designs installed from the live catalog.

### Release 1.3.3

| Check | Result |
| --- | --- |
| Version | 1.3.3 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; `CHANGELOG.md` 1.3.3 section added |
| Tag | `v1.3.3` at commit `3a2da4e` |
| Release workflow | Run `51159364921` on `windows-latest` completed with success |
| Latest | `releases/latest` → `v1.3.3`, not draft, not pre-release |
| Assets | Installer 2,750,356 bytes + `.sig`, MSI 3,592,192 bytes + `.sig`, `latest.json` |
| `latest.json` | names version 1.3.3; installer URL answers HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200 |

### Owner decisions

| Decision | Result |
| --- | --- |
| English 24h wording | "It is fourteen oh five", "It is quarter to twenty one", "It is twenty one hundred"; exact hours use "hundred"; 12h wording unchanged (unit tests + rendered 24h word phrase/fallback checked) |
| Letter grid in 24h | Keeps the phrase fallback; no 24h grid (OLED Fern 24h showed "It is quarter past fifteen" with no period) |
| Analog indicator | Auto / On / Off, default Auto. Auto: label in 12h, none in 24h. On: label in both. Off: never. Checked in DOM and screenshots |

### Live catalog browser check (local production build, Chromium)

- Marketplace → Sync catalog: "53 items · updated just now". Installed Minimal Fern, Flip Studio Fern, Futuristic Lagoon, Analog Classic Fern, Terminal Fern, Ambient Fern, OLED Fern from the live catalog. Custom designs covered the Analog indicator states On/Off and the Sun arc widget (no catalog design uses that widget).
- 12h at 1600×900 and 1366×700: Digital, Flip, World rows (05:12AM / 03:12PM), Binary, Word phrase and Sun arc (5:55 AM / 6:02 PM) showed AM/PM; OLED grid lit only "IT IS PM TEN PAST THREE"; Analog Auto and On showed "PM", Off none.
- 24h at both sizes: zero period elements in Digital, Flip, World rows (05:13 / 15:13), Binary, Word phrase, OLED fallback phrase, Sun arc (05:55 / 18:02) and Analog Auto/Off; Analog On showed "PM" only when explicitly forced.
- No element overflowed the viewport at either size. Screenshots: `docs/screenshots/rel133-*.jpg` (40 files).

### Docs and site

- Landing site `gh-pages` commit `608a2cc`: "New in 1.3.3" section with three cards, nav link, version 1.3.3 in hero, feature and download copy.
- `CHANGELOG.md`: 1.3.3 section. `docs/WINDOWS.md`: analog Auto/On/Off row and "Decisions taken in 1.3.3". README: 1.3.3 verification bullet, tests badge 290, website badge kept. Engineering records updated.

Checks: `tsc --noEmit` pass, `vitest run` 28 files / 290 tests pass, `npm run build` pass, marketplace validator pass (53 submissions), validator self-test pass, repo-wide search for internal host names clean.

Not verified (Windows PC only): installed 1.3.3 app, updater receiving 1.3.3, tray, shortcuts, native clock windows, multi-monitor, sleep/resume; real microphone input.

## Cycle after 1.3.2 — 12-hour mode in every renderer (2026-12-22 UTC)


Scope: local production build of the web app (`npm run build`, `dist` served by `vite preview`), Chromium, Clock Mode at 1600×900 and 1366×700 with Settings → Time → Hour cycle set to 12h and to 24h.

| Check | Result |
| --- | --- |
| `tsc --noEmit` | pass |
| `vitest run` | 28 files, 290 tests pass (12 new in `tests/twelve-hour.test.tsx`) |
| `npm run build` | pass |
| Marketplace validator | 53 submissions valid; catalog 53 items; self-test pass |
| Repo-wide search for internal host names | clean |
| README badge | tests 290; website badge kept |

### Renderer audit (12h / 24h)

| Renderer | Before in 12h | After in 12h | 24h after |
| --- | --- | --- | --- |
| Digital | AM/PM only if the old toggle was on; default off in older elements | AM/PM always shown | no AM/PM |
| Flip | no AM/PM at all (empty placeholder) | split-flap AM/PM card at end of row | unchanged digits-only layout |
| World Clock rows | AM/PM shown; date line has no time | same, plus aria-label period | no AM/PM; date line has no time |
| Analog | 12h dial, no period | optional "Show AM / PM indicator" (default off) draws AM/PM under the pivot | same (real AM/PM when indicator on) |
| Word phrase | AM/PM only through letter grid; phrase had no period; followed element `mode`, not App | follows App cycle; AM/PM chip in 12h | 24h hour words, no period |
| Word English grid | 24h mode still lit 12h words and AM/PM letters | AM/PM letters lit only for the real half-day | falls back to 24h phrase without period |
| Binary | ignored App cycle; encoded 0–23 and showed no AM/PM | Hour cycle App/24h/12h; encodes 1–12; AM/PM label | encodes 0–23; no label |
| Sun arc widget | followed cycle (untested) | sunrise/sunset carry AM/PM (e.g. `5:55 AM`) | no AM/PM (`05:55`) |
| Moon phase / Calendar month | no clock time | no clock time | no clock time |

Browser checks: Minimal, Midnight and Terminal (digital), Flip Studio, Futuristic (world rows), Analog Classic, Ambient (phrase), OLED (grid), Terminal (binary), Sun arc widget, and a design with the analog indicator on. DOM checks found zero period elements in every 24h view and no element overflow at either viewport. OLED grid at 02:55 lit only IT IS, PM, THREE, OCLOCK; 24h OLED showed the phrase "It is five to fifteen". Sun arc 12h: `5:55 AM`, `6:02 PM`, `Night`; 24h: `05:55`, `18:02`, `Night`. Screenshots: 35 files `docs/screenshots/hourcycle-*.jpg`.

Docs: `docs/WINDOWS.md` renderer table, limitations and owner choices; README verification bullet and badge; engineering records.

Owner decisions named: English 24-hour phrasing ("It is fourteen o'clock"; "quarter past zero"), English letter grid has no 24-hour form (phrase fallback), analog AM/PM indicator off by default.

Not verified: real Windows PC (same list as below); no version bump or release this cycle.

## Cycle 1.3.2 — release verification (2026-12-22 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, release v1.3.2, live catalog and raw submissions on the live host, local production build of the web app (Chromium), GitHub Pages landing site.

## Release 1.3.2

| Check | Result |
| --- | --- |
| Version | 1.3.2 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; `CHANGELOG.md` 1.3.2 section added |
| Tag | `v1.3.2` exists (commit `f6c014f`) |
| Release workflow | Run `51150078339` on `windows-latest` completed with success; installer, MSI, `.sig` files and `latest.json` published |
| Latest | `releases/latest` → `v1.3.2`, not draft, not pre-release |
| `latest.json` | HTTP 200, `"version": "1.3.2"`, signed installer URL for `v1.3.2` |
| Installer URL | HTTP 206 to a range request (1024 bytes) |
| MSI URL | HTTP 200 (3,592,192 bytes) |
| Release page | HTTP 200 |

First attempt (run `51147942676`) built the app but failed in "Publish release" because `gh release create --target <sha>` was called when tag `v1.3.2` already existed. Fixed in `.github/workflows/release.yml` (`d2e4b29`): publish from the existing tag with `--verify-tag`, log the publish step. Second run succeeded.

## Live catalog check (live host, not local files)

| Check | Result |
| --- | --- |
| Live catalog | `marketplace/catalog.json`, generatedAt 2026-12-22T18:54:33Z, 53 items: 51 designs, 2 plugins |
| Raw submissions | 51/51 design JSONs fetched from the live host; byte-identical (MD5) to the fixed local files |
| Studio palettes | 4 of 4 distinct (fern, lagoon, indigo, rose) |
| OLED palettes | 4 of 4 distinct |
| Retro palettes | 4 of 4 distinct |
| Ambient palettes | 4 of 4 distinct |
| Minimalist White palettes | 4 of 4 distinct |
| Hour cycle | 45 `"hourCycle"` values in the live designs, all `"inherit"` |

## Local production build (Chromium)

- Marketplace → Sync catalog fetched the live catalog: "53 items · updated just now".
- Installed Studio Rose and OLED Fern from the live catalog; local state held both designs.
- Clock Mode at 1600×900: Studio Rose shows the rose accent rule, rose progress bar and warm dark background; OLED Fern shows the green glowing word clock and green rule. Text and date sit inside the canvas and are legible. Screenshots `docs/screenshots/rel132-studio-rose.jpg`, `docs/screenshots/rel132-oled-fern.jpg`.
- No console or page error during sync, install and Clock Mode.

## Docs and site

- Landing site (`gh-pages` commit `c2541a5`): live page has "New in 1.3.2" with three cards (marketplace palettes fixed, click through stacked elements, hour cycle follows your setting) and version 1.3.2 in the hero, feature text and download copy.
- `CHANGELOG.md`: 1.3.2 section covers the palette fixes, stacked-click cycling and the hour-cycle fix.
- `docs/WINDOWS.md`: section "Hour cycle and older designs" says older copied designs keep their stored switch and tells how to set an element back to "App" (Studio → select Digital Clock, Flip Clock or World Clock → Inspector → Time → Hour cycle → App).
- README: release bullet at v1.3.2, new verification bullet, website badge kept, tests badge 278.

Checks (cycle 1.3.2): `tsc --noEmit` pass, `vitest run` 27 files / 278 tests pass, `npm run build` pass, marketplace validator pass (53 submissions), validator self-test pass, repo-wide search for internal host names clean.

## Not verified (Windows PC only)

- Nothing was run on a real Windows PC.
- The installed 1.3.2 app was not opened: installer run and SmartScreen warning (installers are not code-signed), Marketplace sync and install in the desktop webview, tray, shortcuts, native clock windows and multi-monitor placement, window restore at launch, sleep/resume, updater UI receiving 1.3.2, installed-app screensaver.
- Real microphone input for audio visualizers.
- Studio → History restore in a browser (unit-tested only).
