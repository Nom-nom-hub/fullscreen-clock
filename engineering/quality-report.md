## Cycle 1.7.0 quality pass

- **Spec:** upgrade lock-in covers 1.5.0 and 1.6.0 state, collection drag ordering and bulk add/move/export have keyboard and screen-reader paths, desktop switching updates windows in place without reopening or focusing, and the five real 1.6.0 defects found in the audit are fixed with regressions.
- **Correctness:** 18 new 1.7.0 tests plus all prior tests pass (45 files, 456 tests). Browser checks exercised collection reorder by button and drag, bulk selection, bulk dialog and per-design move controls at both review sizes and themes with no horizontal overflow.
- **Review:** Sourcery 14/14 findings fixed in `cb14b334`; CodeRabbit posted no findings. Regression tests cover skipped-design settings references and rollback that keeps concurrent user edits.
- **Release:** PR #19 merged `df3311ca`; tag `v1.7.0` at `759cc3bb`; Release run `51245088910` succeeded (Rust tests, 45 files / 456 frontend tests, build, publish). Installer 2,817,153 bytes + `.sig` 448, MSI 3,674,112 bytes + `.sig` 448, `latest.json` 751 bytes (1.7.0); range HTTP 206, release page HTTP 200, `releases/latest` v1.7.0. Landing `153dfa86` live: New in 1.7.0 ×2, Version 1.7.0 ×3. Temporary workflow removed.
- **Risks left:** Rust `apply_clock_updates` compiles, passes Rust tests and builds only in Release CI; real WebView2 focus/flash behavior, real upgrade installs and the Windows screensaver need a Windows PC. Installer remains unsigned (SmartScreen note kept).
- **Design follow-up:** `Library.tsx` and `appStore.ts` remain large; the next clean-up should split import/export handlers and collection helpers without changing behavior.

# Quality report

## Cycle 1.14.0 — weather unit, Help page, Clock Mode switching, old review sweep (2026-12-30 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, branch `release/1.14.0`, release v1.14.0. The earlier stopped 1.14.0 attempt never shipped. Current `main` tip before this branch was the helper-workflow commit `a78be268`; the helper workflow is removed in this PR.

### Old review findings sweep

Checked against current code on `release/1.14.0`. “Fixed here” means a change in this release with a regression in `tests/rel114.test.tsx` or the Rust unit tests. “Stale” means the code already handles it, the finding is test-only, or the owner declined it.

| Finding | PR / comment | Status | Reason or fix |
| --- | --- | --- | --- |
| Clock moves to wrong display | #28 `5033216341` | Fixed here | `resolve_display_index` follows identity only and falls back to primary, never the old slot; Rust tests added. |
| Opt-out still changes display setup | #28 `5033216349` | Fixed here | Reconcile is skipped when “Follow displays automatically” is off. |
| Windows attributed to wrong display | #28 `5033216357` | Fixed here | `clockWindowMatchesMonitor` matches by `displayKey`; used by Settings window list and day/night plan. |
| Screensaver ignores display overrides | #28 `5033216369` | Fixed here | Screensaver looks up overrides by display identity key first. |
| Recovery leaves a fake display | #28 `5033216386` | Fixed here | `fallbackPrimaryMonitor` is flagged; synthetic fallback is never reconciled into saved setup. |
| Stale refresh reverts display setup | #28 `5033216391` | Fixed here | Sequence guard drops older `listMonitors()` results. |
| Conflicting display settings lost | #28 `5033216395` | Stale | Normal saves store one identity key per display; legacy keys are migrated before reconcile. The real collision (playlist vs design) is fixed below. |
| Parked assignment discarded | #28 `5033216404` | Fixed here | `applyDesignRemap` remaps `monitors.parked` design targets; regression added. |
| Playlists discarded on collision | #28 `5033216422` | Fixed here | A playlist takes over its display and removes the colliding design assignment; regression added. |
| Unchanged displays skip reconciliation | #28 `5033216434` | Fixed here | Reconcile runs on every refresh unless opted out. |
| Temporary fallback pins primary design | #28 `5033216447` | Fixed here | Unaccepted fallback assignment is removed when the missing display returns; accepted **Keep this** stays. |
| Removed clocks overlap primary clock | #28 `5033216456` | Fixed here | Orphaned clocks go to primary only when free; otherwise they close. |
| Native clocks stay on stale screens | #28 `5033216468` | Fixed here | Display watcher compares empty signatures too and refreshes clocks. |
| Screensaver misses hot-plugged displays | #28 `5033216482` | Fixed here | A display change while the saver runs closes and reopens saver windows for the new set. |
| Windows checks fail before frontend build | #22 `5029483199` | Stale | Release workflow has been green; the temporary PR check builds the frontend before `cargo test`. |
| Present mode shows blank screen | #22 `5029483206` | Fixed here | Eager `ClockLoading` fallback with working Esc/fullscreen exit. |
| Visited previews remain mounted | #22 `5029483219` | Fixed here | `CardPreview` clears `mounted` when far offscreen. |
| Split-file scans accept disconnected code | #22 `5029483229` | Stale | Test-only robustness note; `merged-code-guard.test.ts` and behavior tests exist, no product defect. |
| Fullscreen exit while ClockMode loads | #22 `5029519640` | Fixed here | `ClockLoading` listens for Esc and `fullscreenchange`. |
| Library collection dialog guard | #22 `5029519651` | Stale | Test-only check; Library renders the dialog, no product defect. |
| Dark danger text loses contrast | #21 `5028925053` | Fixed here | Removed dark `--accent-ink` hover override; white text kept. |
| Saved windows same-name swap | #21 `5028925065` | Stale (declined) | Tauri exposes no hardware display ID; identity stays name+resolution, documented; needs a separate migration. |
| Update check install action in checklist | #21 `5028966158` | Stale | Older checklist text, superseded by the 1.13.0 and 1.14.0 checklists. |
| Quit from tray before relaunch in checklist | #21 `5028966175` | Stale | Older checklist text, superseded; window close hides to tray as documented. |
| Concurrent action setup in checklist | #21 `5028966186` | Stale | Older checklist text, superseded by newer checklists. |
| Imported video deleted before use | #20 `5028401728` | Fixed here | Active-import marker plus per-id guard now also wrap `importVideoFile`, matching `storePortableVideoAsset`. |
| In-progress video deleted (shared map overwrite) | #20 `5028401734` | Stale | Guards are already separate `localStorage` keys per asset id and active token; no shared map to overwrite. |
| Local video asset deleted with whitespace URL | #20 `5028401743` | Stale | `sanitizeBackground` already trims `videoSrc`; image src now trims too. |
| Windows restore on wrong display | #20 `5028401751` | Stale (declined) | Same monitor-identity limitation as `5028925065`. |
| Saving opens duplicate windows | #20 `5028401759` | Stale | `upsertSavedWindow` already replaces by stable key and migrates legacy key. |
| Saved display appears unselected | #20 `5028401768` | Stale | Settings picker already uses `savedWindowDisplayValue`; legacy key maps to stable option. |
| Saved clocks reopen on wrong display (test) | #20 `5028401774` | Stale | Test-only robustness note; restore uses the resolver return value today. |
| Variant videos deleted (test) | #20 `5028401780` | Stale | Test-only note; Inspector uses `collectDesignVideoAssetIds` today. |
| In-flight imports can be deleted | #20 `5028401783` | Fixed here | Guard is set before model resolution in `importVideoFile`; `storePortableVideoAsset` guards before `convertFileSrc`. |
| Unreadable video retries repeatedly | #20 `5028401790` | Stale | Test-only note; `Background.tsx` clears the error only when `videoSrc` changes. |
| Concurrent guards overwrite each other | #20 `5028401795` | Stale | Separate key per asset and active token; no read-modify-write map remains. |

### What ran

| Area | Check | Result |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | Pass |
| Unit tests | `npx vitest run` | 55 files / 600 tests pass; new `rel114` 17 tests |
| Production build | `npm run build` | Pass |
| Rust tests | Release CI on `windows-latest` | New 4 `resolve_display_index` tests run with the existing Rust suite |
| Host-name scan | Search repo, app and docs excluding dependencies, build output and git | Clean |


## Cycle 1.6.0 — collections, import conflicts, automatic day/night design, defect pass (2026-12-23 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, branch `release/1.6.0`, release v1.6.0, GitHub Pages landing site, local dev server in Chromium.

### What ran

| Area | Check | Result |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | Pass |
| Unit/UI logic tests | `npx vitest run` | 41 files, 438 tests pass; new: `rel160-collections` 9, `rel160-import-conflicts` 10, `rel160-daynight` 14 |
| Production build | `npm run build` | Pass (Vite warnings only about dynamic import chunking and bundle size) |
| Marketplace | `node marketplace/scripts/validate.mjs --all`; `node marketplace/scripts/selftest.mjs` | 53 submissions valid; selftest pass |
| Host-name scan | grep for internal host names excluding node_modules/dist/.git/shots | Clean |
| Browser review | Chromium dev build, 1600×900 and 1366×700, dark and light | Library collection sections, Import designs preview dialog, Settings → Display Day and night design card viewed; 0 horizontal overflow; screenshots `docs/screenshots/rel160-*.png` |
| PR review | GitHub bot findings on PR #18 | Sourcery declined over 2,500-line OSS limit (2,711 changed lines). CodeRabbit manual request showed “review in progress”; no inline comments or review findings posted. No findings left unaddressed. |
| Release workflow | Tag `v1.6.0` on `windows-latest`, run `51238143696` | Success: Rust tests, frontend tests (41 files / 438 tests), build and publish. Assets: installer 2,805,927 bytes + `.sig` 448, MSI 3,657,728 bytes + `.sig` 448, `latest.json` 751 bytes version 1.6.0; installer range HTTP 206, MSI HTTP 200, release page HTTP 200; `releases/latest` v1.6.0 not draft/pre-release |
| Landing | `gh-pages` `136ff1859d1e3c994859a9b13b084e0d69743524` “Landing site: New in 1.6.0” authored `github-actions[bot]` | Live page shows New in 1.6.0 ×2, Version 1.6.0 ×3, `new160` ×2, no `1.5.0`; temporary workflow removed |

### Defects found and fixed in this cycle

- Skip-all bundle import was not a no-op: it still created empty collections and added alarms. Now returns before videos/collections/alarms; regression test in `rel160-import-conflicts`.
- A replace whose target design vanished during video storage silently added a new design outside capacity accounting. Store now skips it; regression test in `rel160-import-conflicts`.
- A single-display schedule stored under `primary` was lost from the primary display once a second monitor appeared. `scheduleForMonitor` now falls back to `primary` for the primary display; regression test in `rel160-daynight`.
- Library inline collection-create with an existing name toggled the design out of that collection; New collection accepted duplicate names; saved clock windows stored whichever day/night design was showing. Fixed in `src/library/Library.tsx`; source regression test in `rel160-collections`.
- Visual review: removed the repeated “Not shown while day/night is active” note from Library cards because it added noise to every collection card; no other visual issues found at the checked sizes/themes.

### Release facts

- PR #18 merged to `main` at `a7ff388debc403a3964287592e9cd09fc291c646` and tagged `v1.6.0` at the same commit.
- Temporary snapshot/docs workflow was removed after the docs update; `main` workflows are `marketplace.yml` and `release.yml`.

### Left for a real Windows PC

- Native file export/import dialogs (`write_export`, file pickers) and desktop asset storage/playback for video designs.
- Real multi-monitor layout, placement and `list_monitors` behavior, including schedule key changes on hot-plug and primary display changes.
- Scheduled replacement of real open clock windows: open-new-before-close, label selection, always-on-top preservation (`top=1` / `always_on_top`), failure keeping the old window, and restored saved windows on launch.
- Screensaver launch across real displays with schedules, and in-window/desktop clock transition at the minute boundary.
- Upgrading a real 1.5.0 installation and preserving real user collections/settings; checklist items 29–33 in `docs/WINDOWS.md`.
- Rust compile/tests only run in Release CI; no local Rust toolchain.

## Cycle 1.5.0 — 12-hour fix, portable design files, single-display cards review, quiet polish (2026-12-23 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, branch `release/1.5.0`, release v1.5.0, GitHub Pages landing site, local dev server in Chromium.

### What ran and what did not

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 38 files, 405 tests pass (new: rel150-hour-cycle 7, rel150-portable 20, rel150-polish 9) |
| `npm run build` | pass (Vite build, 123 modules) |
| `node marketplace/scripts/validate.mjs --all` | OK: 53 submissions valid |
| `node marketplace/scripts/selftest.mjs` | PASS |
| Repository internal host-name scan | no matches |
| Browser (Chromium, local dev server) | hour-cycle override reproduced + fix/own-format banner/action; portable export with MP4 → clear data → import with fresh asset id; broken import plain error and unchanged library; single-display Settings cards at 1600×900, 1366×700, 390×844 dark and light |
| Rust tests / Windows installer build | not run locally (no Rust toolchain); Release run `51229886120` on `windows-latest` succeeded: `Run Rust tests` (10 tests in source), `Build app and installers`, `Publish release` |
| Release checks | `v1.5.0` published (not draft, not pre-release); assets installer 2,799,633 bytes + `.sig` 448, MSI 3,653,632 bytes + `.sig` 448, `latest.json` 751 bytes with version 1.5.0; installer range HTTP 206, MSI HTTP 200, release page HTTP 200 |
| Landing site | `gh-pages` `d9b416bc0050a0d4a024b7fd488764e25f079ffb` “Landing site: New in 1.5.0” (authored `github-actions[bot]`); live page New in 1.5.0 ×2, Version 1.5.0 ×3, `id="new150"` ×1, no `1.4.0`; temporary workflows removed |
| Real Windows PC | not checked: desktop portable export/import, `write_export` 72 MB, asset reads, file dialogs, installed migration, multiple clock windows, real second monitor |

### PR #17 review triage (Sourcery 20 + CodeRabbit 13 = 33 comments)

Fetched `pulls/17/comments`, issue comments and reviews. **33 valid and fixed, 0 skipped, 0 rejected.** Sourcery posted 20 inline comments on the first review; CodeRabbit posted 13 inline comments when its first review completed. All fixes landed in two review commits before merge (author Teck): `38ed1a2` and `9b98eea`. Sourcery's check on later commits was skipped, and CodeRabbit's automatic review is disabled for repositories under 10 stars, so the follow-up commits were verified with the local gates and targeted tests rather than a fresh bot review.

| Bot | Comment id | File | Finding | Verdict | Fix / evidence |
| --- | --- | --- | --- | --- | --- |
| Sourcery | 5026784689 | `portable.ts` | Imported designs could load remote image/video URLs | Fixed | Portable inspection requires embedded data URLs, allows only `asset://` video refs or inline video, rejects remote media; test |
| Sourcery | 5026784697 | `portable.ts` service | Import reported success before persistence | Fixed | Import awaits `persistNow()`, rolls back designs, extras and stored videos on save failure; test |
| Sourcery | 5026784703 | `appStore.ts` | Fresh 1.5 installs could lose own formats on restart | Fixed | Fresh state starts with both hour-cycle migration markers; persisted-marker reload test |
| Sourcery | 5026784708 | `portable.ts` service | Pre-1.5 imports kept obsolete fixed formats | Fixed | New exports carry `formatPolicy: "preserve"`; files without it inherit Settings; test covers both |
| Sourcery | 5026784716 | `portable.ts` service | Restored collections contained unrelated designs | Fixed | Collection `designIds` map to imported design ids; test |
| Sourcery | 5026784723 | `portable.ts` | Exports included designs imports reject | Fixed | `findPortableAssetRefs` throws on media inspection failure; export refuses remote media; test |
| Sourcery | 5026784727 | `portable.ts` service | Exports could exceed 40-video import limit | Fixed | Export checks distinct video count before reading files; test |
| Sourcery | 5026784733 | `portable.ts` | Mismatched video MIME could fail to play | Fixed | Asset type must match extension; storage derives type from filename/container; test |
| Sourcery | 5026784744 | `portable.ts` service | Concurrent imports could exceed capacity | Fixed | Capacity rechecked after async video storage before commit, inside rollback path |
| Sourcery | 5026784754 | `Library.tsx` | Export set could exceed 200-design import limit | Fixed | Export rejects over 200 designs before reading videos; test |
| Sourcery | 5026784761 | `portable.ts` / store | Normal create/duplicate/save-as-new exceeded 200 limit | Fixed | `saveDesign`, `duplicateDesign`, `createBlankDesign` enforce capacity; test at 200 |
| Sourcery | 5026784763 | `Settings.tsx` | Backup/window failures stayed hidden | Fixed | Store backup list/delete throw; strict desktop variants; web delete rethrows; Settings uses `tryListClockWindows`; tests |
| Sourcery | 5026784768 | `Settings.tsx` | Duplicate failure toasts on backup/restore | Fixed | Settings calls `createBackup(..., { silent: true })` and `restoreBackup(id, { silent: true })`; source test |
| Sourcery | 5026784776 | `portable.ts` service | Cross-window cleanup could delete in-flight imported videos | Fixed | Shared localStorage import guard protects ids until commit/rollback; test with cleanup |
| Sourcery | 5026784783 | `portable.ts` / Inspector | Variant-only videos deleted as unused | Fixed | Cleanup collects base and variant backgrounds; test/source check |
| Sourcery | 5026784790 | `monitors.ts` / Settings | Legacy numeric key made single-display picker blank | Fixed | Single-display Select value normalized to `''`; source test |
| Sourcery | 5026784796 | `portable.ts` service | Exported video `bytes` was always 0 | Fixed | Export computes decoded byte length; test expects 88 bytes for 24+64 MP4 |
| Sourcery | 5026784802 | `rel150-hour-cycle.test.tsx` | Migration marker test never checked persistence | Fixed | Test checks stored marker and reloads state to keep an explicit 24h choice |
| Sourcery | 5026784806 | `rel150-polish.test.ts` | Test did not assert real card buttons | Fixed | Checks IconButton/Button labels and `<button>`/`aria-label` implementation |
| Sourcery | 5026784810 | `rel150-hour-cycle.test.tsx` | Analog indicator test passed via digital clock output | Fixed | Renders `AnalogClock` alone and checks AM/PM present in 12h, absent in 24h |
| CodeRabbit | 5026839224 | `Library.tsx` | Collection memberships flattened on backup import | Fixed | Same collection id mapping as Sourcery 5026784716; bundle test |
| CodeRabbit | 5026839232 | `io.ts` | Inline video could be accepted then truncated by schema | Fixed | Portable inspection rejects inline video over 4,000,000 chars with a plain error; test |
| CodeRabbit | 5026839241 | `portable.ts` | Long video name lost its extension | Fixed | Shortening keeps validated extension within 160 chars; test |
| CodeRabbit | 5026839248 | `portable.ts` service | Asset count checked after reading videos | Fixed | Export checks 40-video limit before reading files; test |
| CodeRabbit | 5026839257 | `portable.ts` service | 201-design export produced unimportable file | Fixed | Export limit check before reading files; test |
| CodeRabbit | 5026839268 | `portable.ts` service | 72 MB limit measured UTF-16 units, not bytes | Fixed | Export and `parseJson` use UTF-8 byte length; helper test |
| CodeRabbit | 5026839277 | `portable.ts` service | Capacity not rechecked after video storage | Fixed | Recheck before commit with rollback; same fix as Sourcery 5026784744 |
| CodeRabbit | 5026839282 | `portable.ts` service | Bundle alarm label object could reach React render | Fixed | Bundle collections/alarms validated in `importDesignText` before assets or state; test |
| CodeRabbit | 5026839290 | `Settings.tsx` | Backup-list failure looked like no backups | Fixed | Strict desktop adapter + store propagation + Settings catch; source/test |
| CodeRabbit | 5026839295 | `Settings.tsx` | Failed restore claimed current designs were kept | Fixed | Restore restores previous state on storage failure and keeps newer remote state on conflict; backups tests |
| CodeRabbit | 5026839299 | `Settings.tsx` | Backup deletion failure was swallowed | Fixed | Web and desktop delete paths propagate failure to Settings handler; source test |
| CodeRabbit | 5026839306 | `Settings.tsx` | Clock-window failure looked like no windows open | Fixed | Settings calls `tryListClockWindows()` and treats null as failure; source test |
| CodeRabbit | 5026839314 | `appStore.ts` | Fresh state saved with empty migration markers | Fixed | Fresh state records both markers; persisted-marker reload test |

### Known gaps and limits

- The 72 MB file cap allows one 48 MB video (about 64 MB as base64) plus design JSON; exports with several large videos are refused with a plain message rather than split.
- Portable export/import tests use a tiny valid MP4 header, not a full-length video; the 48 MB / 72 MB boundaries and real `<video>` playback of a remapped asset were not exercised end to end.
- Older custom designs are auto-migrated once; a user who wants an explicit 12h/24h choice after 1.5.0 can set it again in Studio and it stays, marked as own format.
- Sourcery and CodeRabbit reviewed the initial PR commit; their 33 findings were all fixed in two follow-up commits. Sourcery skipped re-review after those pushes and CodeRabbit automatic review is disabled below 10 stars; the follow-ups were checked by TypeScript, 405 Vitest tests, Vite build, marketplace validator/selftest and host-name scan.
- PR #17 was merged to `main` at `7c7b84521b9f167306d9348b330c412d398546b1` and tagged `v1.5.0` at the same commit; the docs-push style follow-up did not change app code. No new bot re-review happened on the two follow-up review-fix commits (Sourcery skipped, CodeRabbit auto review disabled under 10 stars).

## Cycle 1.4.0 — local video backgrounds, fullscreen screensaver, per-monitor UI, PR #16 review and release (2026-12-23 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, PR #16 (`release/1.4.0`), release v1.4.0, GitHub Pages landing site, local production build (Chromium).

### PR #16 review triage (Sourcery 21 + CodeRabbit 18 = 39 comments)

Fetched `pulls/16/comments`, issue comments and reviews. **39 valid and fixed, 0 skipped, 0 rejected.** Sourcery posted 21 inline comments; CodeRabbit posted 18 inline comments after its review completed. Every fixed finding has a unit/Rust/source test or a browser check where applicable.

| Bot | Comment id | File | Finding | Verdict | Fix / evidence |
| --- | --- | --- | --- | --- | --- |
| Sourcery | 5026291660 | `filesystem.rs` | Existing video assets overwritten at same-ms timestamp | Fixed | Unique asset id chosen before write, checked on disk and DB; Rust test `asset_ids_are_unique_within_the_same_millisecond` |
| Sourcery | 5026291665 | `ClockMode.tsx` | Saver stays open on other displays | Fixed | Input closes every screensaver-labelled window via `listClockWindows` + `screensaver` flag; helper/source tests |
| Sourcery | 5026291669 | `Inspector.tsx` | Pending import attaches to another design | Fixed | Capture design id/source and import generation; stale completions cleaned up and ignored; source test |
| Sourcery | 5026291676 | `App.tsx` | Partial saver launch covers only some displays | Fixed | Any failed/empty open closes opened windows and uses in-window overlay; source test |
| Sourcery | 5026291682 | `App.tsx` | Saved monitor assignments disappear on stale list | Fixed | `reconcileAssignments` keeps absent displays; failed discovery returns empty and app keeps last list; tests |
| Sourcery | 5026291686 | `Background.tsx` | Poster disappears while loading/remount | Fixed | Loading state shows validated poster; renderer shows poster while play has no loaded frame; remount keyed on state kind; tests |
| Sourcery | 5026291691 | `videoBackground.ts` | Lookup failure marks videos missing | Fixed | `listVideoAssetsStrict` returns null on failure; hydration stays incomplete and retries; test |
| Sourcery | 5026291699 | `videoBackground.ts` | URL video errors do not render | Fixed | `useVideoAsset` subscribes for nonempty URL sources; background source test + existing error test |
| Sourcery | 5026291704 | `Settings.tsx` | Library/Settings show stale displays | Fixed | App passes live monitors to Library, Settings, MonitorSummary and DisplaysManager; source tests |
| Sourcery | 5026291709 | `ClockMode.tsx` | Clock windows run competing savers | Fixed | Desktop fullscreen saver timer disabled in ordinary clock windows; main window coordinates saver windows; source test |
| Sourcery | 5026291716 | `App.tsx` | Clock use does not reset idle timer | Fixed | `relay_user_activity` emits `user-activity` from clock window (throttled) and App resets idle timer; source tests |
| Sourcery | 5026291722 | `App.tsx` | Saver labels forgotten on lookup failure | Fixed | `tryListClockWindows` returns null on failure; idle tick preserves tracked labels; source test |
| Sourcery | 5026291729 | `Inspector.tsx` | Removed videos keep disk space | Fixed | Unused-video cleanup checks designs, draft and history, then deletes desktop/browser assets; test |
| Sourcery | 5026291733 | `filesystem.rs` | Failed save leaves orphan file | Fixed | Insert failure removes newly written file; source/Rust checks |
| Sourcery | 5026291738 | `App.tsx` | Input cannot cancel saver startup | Fixed | Generation counter checked after every await; input/hotkey cancels pending launch and closes opened windows; source test |
| Sourcery | 5026291742 | `videoBackground.ts` | Removed video shows missing-file warning | Fixed | Empty local source returns `color` before missing checks; test |
| Sourcery | 5026291749 | `lib.rs` | Custom saver hotkey resets on restart | Fixed | App registers saved shortcuts after settings load; desktop converts `Mod` and Settings warns on failure; source tests |
| Sourcery | 5026291756 | `App.tsx` | Assignments follow monitor slots | Fixed | Stable monitor keys (name+resolution) in Rust and browser; migration and reorder test |
| Sourcery | 5026291761 | `defaults.ts` | README screensaver description outdated | Fixed | README screensaver section updated for fullscreen default and unconditional exit |
| Sourcery | 5026291768 | `rel140-monitors.test.ts` | Monitor wrapper regressions pass | Fixed | Added `listMonitors()` browser globals test asserting single vs preview UI state |
| Sourcery | 5026291773 | `rel140-screensaver.test.ts` | Keyboard exit regressions pass | Fixed | Added `bindScreensaverExit` event dispatch test for key/mouse/pointer/touch/wheel + unbind |
| CodeRabbit | 5026373319 | `shortcuts.rs` | `Mod` not parsed; unregister before validation | Fixed | Convert `Mod` to `CommandOrControl` in desktop; Rust parses all before unregistering; Settings reports failure |
| CodeRabbit | 5026373326 | `lib.rs` | Saved screensaver shortcut not applied after load | Fixed | App registers saved accelerators after settings load; source test |
| CodeRabbit | 5026373336 | `tauri.conf.json` | Missing `protocol-asset` Cargo feature | Fixed | Added `protocol-asset` to `tauri` features in `Cargo.toml`; Release CI build passed |
| CodeRabbit | 5026373343 | `App.tsx` | Failed discovery deletes assignments | Fixed | Desktop `listMonitors` failure returns empty; App ignores empty desktop result and reconcile preserves assignments |
| CodeRabbit | 5026373353 | `ClockMode.tsx` | Resume wakes launched screensaver | Fixed | Resume handlers skip `wake()` for launched saver; source check |
| CodeRabbit | 5026373362 | `ClockMode.tsx` | Input closes only one saver window | Fixed | `exitSaver` closes all screensaver-labelled windows; source test |
| CodeRabbit | 5026373368 | `Background.tsx` | Loop correction uses unbounded start | Fixed | Added `boundedVideoStart` used by metadata and loop correction; unit test |
| CodeRabbit | 5026373376 | `Inspector.tsx` | URL sources not resolved for Studio error | Fixed | Inspector passes `bg.video.src` for all video sources; source test |
| CodeRabbit | 5026373381 | `Inspector.tsx` | Stale import overwrites new source/design | Fixed | Import generation + ownership check; completion merges into current video settings; source test |
| CodeRabbit | 5026373388 | `Library.tsx` | Library never sees new displays | Fixed | Library consumes live monitors prop from App; source test |
| CodeRabbit | 5026373396 | `videoBackground.ts` | IDB write resolves before commit | Fixed | Wait for transaction `oncomplete`/error/abort; tests |
| CodeRabbit | 5026373401 | `videoBackground.ts` | Hydration cannot recover from failure | Fixed | Strict listing + incomplete hydration retry test |
| CodeRabbit | 5026373407 | `videoBackground.ts` | URL sources not subscribed to errors | Fixed | `useVideoAsset` subscribes for nonempty URL sources; source test |
| CodeRabbit | 5026373417 | `videoBackground.ts` | Long filename loses extension | Fixed | Rust sanitizer truncates keeping extension; Rust test |
| CodeRabbit | 5026373423 | `videoBackground.ts` | Poster hidden during hydration | Fixed | Loading state sets `showPoster` from validated poster; test |
| CodeRabbit | 5026373431 | `Settings.tsx` | Settings gate uses stale list | Fixed | Settings consumes live monitors prop; source test |
| CodeRabbit | 5026373439 | `Settings.tsx` | Saved windows hidden on one display | Fixed | Per-display card gated by `multiDisplay`; Saved/Open clock windows cards stay visible; source test |
| CodeRabbit | 5026373443 | `Settings.tsx` | Old shortcut lists miss screensaver default | Fixed | `buildSettings` merges defaults by id preserving custom accelerators; storage test |

### Release 1.4.0

| Check | Result |
| --- | --- |
| Version / PR | 1.4.0 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; PR #16 branch `596690a69a6c3c426af9c1e0263eb42625a641a0` merged to `main` at `ca20266bddce744bd436188b05b75ae6e8dedd57`; tag `v1.4.0` at `ca20266` |
| Local gates | `npx tsc --noEmit` pass; `npx vitest run` 35 files / 368 tests pass; `npm run build` pass; marketplace validator 53 valid; validator selftest pass; host-name scan clean |
| Browser checks (local production build, Chromium) | Local WebM import, 320×180 JPEG poster, IndexedDB `fullscreen-clock-assets`, `asset://` + poster with no `data:video/` in saved design, playback `readyState` 4, survives reload; reduced motion shows still poster, no `<video>`; missing asset shows badge + Studio error and design colour. Fullscreen screensaver `is-fullscreen`, `cursor: none`, no exit button, exits on mouse move/key, toggles with `Ctrl+Alt+L`. Single-display Library 0 pickers/Display buttons; Settings no Monitors card or per-display manager; `?previewDisplays=2` shows 13 pickers/buttons and two-row manager. UI at 1600×900, 1366×700, 390×844 dark and light, 0 horizontal overflow; Inspector reachable at 390 with left shelf collapsed. Review fixes after this pass were logic/source-tested; saved-window cards on single display were not re-imaged. |
| Release workflow / assets | Run `51219734798` on `windows-latest` succeeded: `Run Rust tests` (10 tests), `Run frontend tests` (35 files, 368 tests), `Build app and installers`, `Publish release`. Assets: `Fullscreen.Clock_1.4.0_x64-setup.exe` 2,792,919 bytes, its `.sig` 448 bytes, `Fullscreen.Clock_1.4.0_x64_en-US.msi` 3,645,440 bytes, its `.sig` 448 bytes, `latest.json` 751 bytes. `releases/latest` → `v1.4.0` (not draft, not pre-release); `latest.json` → version 1.4.0; installer range HTTP 206 (1024 bytes), MSI HTTP 200, release page HTTP 200. |
| Landing site | `gh-pages` `73be7b31aa76fefb5adacc0dc451bb8b7fe353f8` “Landing site: New in 1.4.0” (authored `github-actions[bot]`); live page has `New in 1.4.0` (2), `Version 1.4.0` (3), `id="new140"` (1), no `1.3.9`; temporary landing workflow removed; `main` workflows are `marketplace.yml` and `release.yml`. |
| Not checked | Real Windows PC (asset protocol playback, app data writes, desktop saver windows, global shortcut registration, per-monitor placement/reordering with a real second monitor) and visual re-check of the two retained Settings cards on a single display after review fixes. No local Rust toolchain; Rust tests and Windows build ran in Release CI. |

## Cycle 1.3.9 — Older bot review triage, PR #15 review fixes and release verification (2026-12-22/23 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, older review comments on PRs #2, #4, #5, #6, #10 and #11, new PR #15 review comments, release v1.3.9, GitHub Pages landing site, local production build (Chromium).

### Triage of older PRs #2, #4, #5, #6, #10 and #11 (23 Sourcery inline comments)

Fetched `pulls/{2,4,5,6,10,11}/comments` and issue comments. PR #2/#4/#5/#10 CodeRabbit reviews reported “Review failed (PR closed)”; PR #11 reached its review limit; no CodeRabbit defects. **16 valid and fixed, 7 skipped (already fixed on main or no longer real), 0 rejected.**

| PR | Comment id | Finding | Verdict | Fix / evidence |
| --- | --- | --- | --- | --- |
| #2 | 5022012105 | `goToSettings(section)` does nothing while Settings is already open | Fixed | Shared Settings listener switches section from the event detail while mounted (`createSettingsSectionListener`); browser: direct `settings:weather` switched to Weather |
| #2 | 5022012119 | `settings:<section>` from another page opens General | Fixed | `createAppSettingsNavigationListener` carries the section; accepted navigation remembers it for Settings (`rememberSettingsSection`); browser: Utilities → Weather settings opened Weather |
| #4 | 5022352073 | Existing installed marketplace clocks keep fixed 12h/24h | Fixed | One-time `hour-cycle-inherit-installs` migration covers base + `variants[].elements`, keeps other edits; storage tests + browser seeded old install |
| #4 | 5022352091 | Copied starter template clocks ignore the app setting | Fixed | `marketplace/templates/design-submission.json` both sample clocks use `hourCycle: "inherit"`; `tests/hour-cycle.test.ts` asserts it |
| #5 | 5023383144 | Saved extras disappear when no designs/settings rows exist | Fixed | `load_state_impl` counts all `state_extra` rows; Rust test `extras_alone_count_as_saved_state` |
| #5 | 5023383148 | Older snapshot erases newer install records | Fixed | Revision optimistic lock (`__state_revision`) rejects stale and revision-less snapshots; force save only for recovery; Rust tests + AppStore merge/serialization tests |
| #6 | 5023433460 | Unsaved same-design draft discarded when opening in Studio | Fixed | `guardOpenDesign` keeps `keep-draft`; App uses it; editor test + browser: dirty draft name stayed after Present → Edit in Studio |
| #6 | 5023433469 | Main window misses request sent before listener registration | Fixed | `startPendingOpenHandshake` awaits listener then takes pending; Rust stores numbered request; regression handshake test |
| #6 | 5023433516 | Request dropped when design is still loading | Fixed | Pending queue stays until `appStore.getDesign` finds the id; retry effect `[app.ready, app.designs]`; queue test |
| #6 | 5023433528 | Clock webview closes before open request is sent | Fixed | `ClockMode.openEditor` calls `onOpenEditor` first; desktop App sends `openInStudio` then closes its labelled window; source test |
| #6 | 5023433540 | Edit in Studio closes every clock window | Fixed | Close passes the current window label only; source test |
| #6 | 5023433549 | Cancelled edit confirmation traps the clock | Fixed | `ClockMode` leaves fullscreen/exits only when result !== false; desktop keeps clock on failed request; source test |
| #10 | 5024051905 | Version metadata advertises 1.3.4 (below published 1.3.5) | Skipped | Already fixed: main was 1.3.8; release 1.3.9 bumps all three version files to 1.3.9 |
| #10 | 5024051908 | Duplicate marketplace designs remain in library | Skipped | Already fixed in 1.3.5: `src/services/dedupe.ts` and adoption exist on main; tests pass |
| #10 | 5024051912 | Minimal palettes still look alike | Skipped | Already fixed in 1.3.6: 28 submissions recoloured; palette test passes |
| #10 | 5024051920 | RGBA palette differences fail the palette test | Fixed | `tests/theme-palettes.test.ts` parses rgba/hsla/8-digit hex; self-tests |
| #10 | 5024051929 | Picker controls get clipped near edges | Skipped | Already fixed in 1.3.6: `ColorField` portal + clamp + `.colorfield-pop`; present on main |
| #10 | 5024051934 | Escape no longer closes the colour picker | Skipped | Already fixed: `ColorField` has the keydown Escape listener on main |
| #10 | 5024051944 | Picker open state is not announced | Skipped | Already fixed: trigger has `aria-pressed={open}` on main |
| #10 | 5024051950 | Dormant colors satisfy the palette check | Fixed | `colorSignature` reads only the selected background, enabled overlay and visible elements; self-test for hidden/inactive colors |
| #11 | 5024051187 | Valid rgba/8-digit palette hues fail uniqueness check | Fixed | Same parser upgrade in `tests/theme-palettes.test.ts`; self-test includes rgba and 8-digit hex |
| #11 | 5024051198 | Terminal Lagoon theme renders green, not cyan | Skipped | Already fixed: `fc-terminal-lagoon.json` uses cyan lagoon colours; verified on main |
| #11 | 5024051209 | Identical palettes pass uniqueness via inactive config fields | Fixed | Active-only visible signature; self-test ignores inactive gradient/animated fields |

### PR #15 review comments (Sourcery 12 + CodeRabbit 9)

PR #15 was opened for the fixes above. All inline comments were read after each push. Sourcery posted 12 comments: **12 valid and fixed** across follow-up commits. CodeRabbit posted 9 comments on the first commit: **9 valid and fixed** (2 were already fixed in the next commit before those comments posted), then skipped re-review of later commits because the repository has fewer than 10 stars.

| Bot | Comment id | File | Finding | Verdict | Fix / evidence |
| --- | --- | --- | --- | --- | --- |
| Sourcery | 5025549251 | `db.rs` | Older build without revision overwrites newer data | Fixed | Missing revision counts as 0; rejected once DB revision > 0; Rust test `snapshot_without_revision_is_rejected_after_first_save` |
| Sourcery | 5025549260 | `appStore.ts` | Local edits disappear after stale save reload | Fixed | Three-way merge (`stateMerge.ts`) with saved-base snapshot + retry; `tests/state-merge.test.ts`, stale-save test |
| Sourcery | 5025549268 | `appStore.ts` | Recovered older backup rejected as stale | Fixed | Recovery uses `persistNow({ force: true })`; Rust force test + backup recovery test |
| Sourcery | 5025549277 | `appStore.ts` | Backup restore reports false success | Fixed | `persistNow` returns boolean; restore checks result and reloads newer state on rejection; test |
| Sourcery | 5025549285 | `App.tsx` | Startup misses pending design requests | Fixed | Listener awaited before startup take, then focus/visibility/interval retries; handshake test |
| Sourcery | 5025549292 | `windows.rs` | Failed emission strands stored request | Fixed | Request stored with seq and command returns Ok; main window retries pending slot; Rust + handshake test |
| Sourcery | 5025549299 | `App.tsx` | Older concurrent request opens the wrong design | Fixed | Monotonic seq in Rust, ordered queue rejects stale seq, conditional clear by seq; tests |
| Sourcery | 5025549310 | `App.tsx` | Clock closes when design fails to open | Fixed | Return before close when `openInStudio` fails; source test checks `if (!asked)` early return |
| Sourcery | 5025549317 | `App.tsx` | Cancelled settings navigation leaves stale section | Fixed | `goToSettings` does not store; App remembers only in accepted callback; browser: Cancel then Settings opened General |
| Sourcery | 5025549320 | `regressions.test.ts` | Navigation wiring test passes without listeners | Fixed | Tests dispatch `fsc:navigate` through shared App/Settings listener helpers and assert handoff |
| Sourcery | 5025549324 | `regressions.test.ts` | Pending handoff test only checks source strings | Fixed | Queue/order tests + `startPendingOpenHandshake` test covers listener-before-take, late/stale events, retry |
| Sourcery | 5025549329 | `editor.test.ts` | Draft-discard test ignores App path | Fixed | Test runs `guardOpenDesign` with real editorStore; regression test checks App uses it |
| CodeRabbit | 5025641838 | `App.tsx` | Register live listener before startup take | Fixed | Already fixed in follow-up commit: `startPendingOpenHandshake` awaits listen before take; handshake test |
| CodeRabbit | 5025641852 | `App.tsx` | StrictMode cancellation consumes pending request | Fixed | Handshake checks `isCancelled` before calling take, so replay still reads the slot |
| CodeRabbit | 5025641861 | `App.tsx` | App recreates section handoff after Settings consumed it | Fixed | App listener returns early when Settings is mounted; browser: Weather → Library → Settings opened General |
| CodeRabbit | 5025641870 | `App.tsx` | Confirmation hidden behind retained clock | Fixed | `.modal-backdrop` z-index 500 above `.clock-mode` 400; browser: dialog visible above clock, Cancel kept clock |
| CodeRabbit | 5025641878 | `appStore.ts` | Saved variants keep fixed hour cycle | Fixed | Migration maps `variants[].elements` too; storage test asserts variant name/duration kept |
| CodeRabbit | 5025641886 | `appStore.ts` | Overlapping saves from one window submit same revision | Fixed | `saveChain` serializes saves; second payload built after first revision; concurrency test |
| CodeRabbit | 5025641896 | `appStore.ts` | Rejected backup restore reported as success | Fixed | Same `persistNow` boolean outcome fix as Sourcery 5025549277; test |
| CodeRabbit | 5025641904 | `theme-palettes.test.ts` | Fully transparent colours split signatures | Fixed | Alpha 0 rejected in hex8/rgb/rgba/hsl/hsla; self-test |
| CodeRabbit | 5025641914 | `theme-palettes.test.ts` | Empty image/video backdrop colour ignored | Fixed | `bg.color` included when image/video `src` is empty; self-test |

### Release 1.3.9

| Check | Result |
| --- | --- |
| Version / PR | 1.3.9 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; fixes merged from PR #15 (merge commit `1e0375b`); release commit and tag `v1.3.9` at `cebb7d5ad01299bb4036f3081f0066591bd0f060`; merged PR #15 at `1e0375b` |
| Local gates | `npx tsc --noEmit` pass; `npx vitest run` 32 files / 335 tests pass; `npm run build` pass; marketplace validator 53 valid; validator self-test pass; host-name scan clean |
| Browser checks (local production build, Chromium) | Hour-cycle migration: seeded installed 24h clock switched to `inherit`, name/other edits kept, marker saved, later explicit 12h kept. Settings: direct `settings:weather` while open showed Weather, then Library → Settings opened General; cancelled dirty-draft navigation then sidebar Settings opened General. Studio: dirty same-design draft survived Present → Edit in Studio; dirty different design showed confirm dialog above retained clock (z 500 vs 400), Cancel kept clock. |
| Release workflow / assets | First run `51206718815` failed at `Run Rust tests`: the older whole-state test saved snapshots without the new revision field, so its second save was rejected. Test fixed in `cebb7d5` to pass loaded revisions; tag moved to `cebb7d5`; run `51209231562` on `windows-latest` succeeded (7 Rust tests, 32 files / 335 frontend tests). Assets: `Fullscreen.Clock_1.3.9_x64-setup.exe` 2,762,542 bytes, its `.sig` 448 bytes, `Fullscreen.Clock_1.3.9_x64_en-US.msi` 3,600,384 bytes, its `.sig` 448 bytes, `latest.json` 751 bytes. `releases/latest` → `v1.3.9` (not draft, not pre-release); `latest.json` → version 1.3.9; installer range HTTP 206 (1024 bytes), MSI HTTP 200, release page HTTP 200. |
| Landing site | `gh-pages` `bfdce5a20fb8c49de228340dfbf1658a2ba1a2e9` “Landing site: New in 1.3.9”; live page has `New in 1.3.9` (2), `Version 1.3.9` (3); temporary workflows removed; main at `cebb7d5`. |

## Cycle 1.3.8 — Sourcery triage, Utilities redesign and release verification (2026-12-22 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, PRs #7, #9, #13 and #14 review comments, release v1.3.8, GitHub Pages landing site, local production build (Chromium).

### Sourcery triage (all inline comments on PRs #7, #9, #13, #14)

Fetched `repos/Nom-nom-hub/fullscreen-clock/pulls/{7,9,13,14}/comments` and issue comments. 29 inline comments from `sourcery-ai[bot]` total: **28 valid and fixed, 1 already fixed on main, 0 rejected.** CodeRabbit summaries contained no defects: PR #7 and #9 reported “Review failed (PR closed)”, PR #13 “review in progress”, PR #14 none.

| PR | Comment id | Finding | Verdict | Fix / evidence |
| --- | --- | --- | --- | --- |
| #7 | 5023693881 | Uninstall removes a shared design | Fixed | `uninstallMarketplaceItem` keeps design ids referenced by other install records; reinstall replacement does the same; test “shared marketplace designs stay installed” |
| #7 | 5023693892 | Saved references lose remapped designs | Fixed | `applyDesignRemap` remaps history snapshots and `settings.windows.saved`; store keeps `remapped.history`; test “remaps history snapshots and saved clock windows” |
| #7 | 5023693903 | Uninstall deletes a user design | Already fixed on main | Current main filters `d.origin === 'imported'` in `uninstallMarketplaceItem`; no change needed |
| #7 | 5023693919 | Installing renames a built-in design | Fixed | Adoption only matches `origin === 'imported'`; test keeps a built-in `Aurora Bokeh 2` unchanged |
| #7 | 5023693934 | Package installs duplicate designs | Fixed | Adoption pool is `[...designs, ...newDesigns]` |
| #7 | 5023693949 | Adoption creates ambiguous names | Fixed | Restores names with `uniqueName(d.name, pool, existing.id)` |
| #9 | 5023947985 | Expand leaves sidebar collapsed | Fixed | Removed forced rail rules from the 1080px media block; narrow windows start collapsed in state; browser at 900px: Expand gave 228px width and visible labels |
| #9 | 5023947996 | Header controls overflow into content | Fixed | Sidebar 14.25rem, brand flex shrink + ellipsis, toggle fixed; at 900px brand right 177.4 < toggle left 183.0 |
| #9 | 5023948004 | Studio button has no accessible name | Fixed | `aria-label` on all five nav buttons; browser labels present |
| #9 | 5023948015 | Tabs disagree about sidebar preference | Fixed | `storage` event listener updates `sidebarCollapsed`; browser storage events collapsed and expanded the sidebar |
| #9 | 5023948025 | Collapsed storage chip loses status dot | Fixed | Selector hides `> span:not(.dot)`; browser at 390px dot visible |
| #9 | 5023948038 | Branding overlaps toggle | Fixed | Same header fix; no clipping at 1600×900, 1366×700 or expanded 900px |
| #13 | 5024232569 | Previews contact embedded hosts | Fixed | `sanitizePreviewDesign` clears remote `image.src`/`video.src`; test checks stripped `https://evil.example/tracker.png` |
| #13 | 5024232581 | Malformed previews break the marketplace | Fixed | `sanitizePreviewDesign`/`sanitizePreviewPackage` validate with `validateDesign`, skip invalid plugin designs, reject invalid design packages; tests pass null and 42 through and keep only the valid design |
| #13 | 5024232588 | Cleared previews return stale packages | Fixed | Generation counter in `previews.ts`, queue cleared in `clearPreviews`; fake-timer test resolves a pending fetch after clear and cache stays empty |
| #13 | 5024232593 | Scrolled-away previews keep playing | Fixed | Continuous `IntersectionObserver` updates `inView`; `StageSurface playing={inView}`; background CSS and audio draw loop pause when not playing |
| #13 | 5024232601 | Synced cards stay on placeholders | Fixed | Preview effect depends on `entry?.status`; `clearPreviews()` emits and visible cards request again |
| #13 | 5024232607 | Background refresh keeps stale previews | Fixed | `syncMarketplace` calls `clearPreviews()` when any catalog updates; manual sync still calls it |
| #13 | 5024232613 | Transient failures persist all session | Fixed | Error entries are deleted after `PREVIEW_RETRY_MS` (5 s) and the status-dependent effect requests again; fake-timer test |
| #14 | 5024335282 | Variants retain old colours | Fixed | `applyAccentChange` shifts each variant's elements and accent; test “shifts saved variant colours and variant accents too” |
| #14 | 5024335291 | Authored text changes unexpectedly | Fixed | Only colour-valued keys (`*color`, `fill`, `stroke`) are rewritten; test keeps `el.name` and `config.text` unchanged |
| #14 | 5024335301 | Loop toggle has no effect | Fixed | Removed forced `infinite` rules for Rotate/Pulse/Float/Breathe; `data-loop="true"` controls iteration count; choosing them still defaults loop on |
| #14 | 5024335314 | Entrance animations repeat | Fixed | Inspector sets `loop: looping` when the animation type changes |
| #14 | 5024335329 | Offscreen previews keep animating | Fixed | `.fsc-stage[data-play="false"]` pauses `.fsc-bg-layer` and blobs; `playing` reaches `AudioVizView`, whose draw loop only requests frames while playing |
| #14 | 5024335340 | Reduced-motion scrolling still animates | Fixed | `.page { scroll-behavior: auto }` under `prefers-reduced-motion: reduce` and `[data-reduced-motion="true"]`; browser computed `auto` vs `smooth` |
| #14 | 5024335352 | HSL colors keep their old hues | Fixed | `parseAccentColor` accepts `hsl()`/`hsla()`; test rotates `hsl(30, 100%, 68%)` to hue 220 |
| #14 | 5024335365 | Some chromatic colors retain old hues | Fixed | Only saturation below 0.01 is neutral; test shifts `hsl(30, 15%, 86%)` |
| #14 | 5024335376 | Reduced-motion setting stops animation loops | Fixed | Removed `.fsc-el` from the `[data-reduced-motion="true"]` disable block in `clock.css`; test checks the block |
| #14 | 5024335385 | Loop regressions go undetected | Fixed | Test asserts the `data-loop` rule is after the four animation rules, no rule forces infinite against it, and Inspector contains `loop: looping` |

### Release 1.3.8

| Check | Result |
| --- | --- |
| Version | 1.3.8 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.8 section |
| Tag | `v1.3.8` at commit `2038ac1` |
| Release workflow | Run `51189638590` on `windows-latest` completed with success; `Run Rust tests` 3 passed, `Run frontend tests` 31 files / 313 tests passed (marketplace 25, accent-color 9, guard 4), build and publish succeeded, log line `Published v1.3.8 with asset Fullscreen.Clock_1.3.8_x64-setup.exe` |
| Latest | `releases/latest` → `v1.3.8`, not draft, not pre-release |
| Assets | Installer 2,757,220 bytes + `.sig` (448 bytes), MSI 3,596,288 bytes + `.sig` (448 bytes), `latest.json` (751 bytes) |
| `latest.json` | names version 1.3.8; installer URL answers HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200 |

### Utilities redesign checks

Local production build, Chromium, screenshots `docs/screenshots/rel138-utilities-before-{1600x900,1366x700,390x844}.jpg`, `rel138-utilities-after-{1600x900,1366x700,390x844}.jpg`, `rel138-utilities-light-1600x900.jpg`.

| Check | Result |
| --- | --- |
| Structure | 5 `.util-card` cards in 2 groups (`Timers`, `Schedule & conditions`); header eyebrow `Focus tools`, title `Utilities`, one-line purpose; icon tile, description, status badge, display panel and meta per card |
| 1600×900 dark / light | three timer cards in a row, Alarms (2 columns) + Weather; light theme card gradient rgb(243,241,236)→rgb(251,250,248) on rgb(239,237,232) |
| 1366×700 dark | three timer cards in a row, alarms + weather below, no overlap |
| 390×844 dark | sidebar rail, single-column cards, 0 horizontal overflow |
| Actions | Stopwatch Start ran (`Running`, 00:00.40), Pause and Reset; Countdown 1 min (`1:00`, `Running`), Pause/Reset; Pomodoro start/pause/reset; alarm added (1 row) and deleted (0 rows); Weather settings opened Settings with Weather visible; Enable notifications button kept |

### Docs and site

- Landing site `gh-pages` commit `cee980c`: “New in 1.3.8” section with four cards, nav link, version 1.3.8 in hero, feature and download copy. Live page shows “New in 1.3.8” (2) and “Version 1.3.8” (3).
- `CHANGELOG.md`: 1.3.8 section. `docs/WINDOWS.md`: “Sourcery review fixes and Utilities redesign (1.3.8)”, expanded smoke-test checklist for 1.3.6–1.3.8 and manual checklist items 20–24. README: tests badge 313, 1.3.8 verification bullet, release facts, not-verified note, website badge kept. Engineering records updated.

Checks: `tsc --noEmit` pass, `vitest run` 31 files / 313 tests pass locally, `npm run build` pass, Rust tests 3 passed (CI), frontend tests 313 passed (CI), marketplace validator pass (53 submissions), validator self-test pass, repo-wide search for internal host names clean.

Not verified (Windows PC only): installed 1.3.8 app, updater receiving 1.3.8, Utilities and sidebar in the Windows webview, preview remote-media blocking/retry, variant accent and audio visualizer pause (covered by unit/CSS/source tests, not clicked through in a browser), plus the earlier Windows-only items. A short smoke-test checklist for 1.3.6–1.3.8 is in `docs/WINDOWS.md`.

## Cycle 1.3.7 — release verification (2026-12-22 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, release v1.3.7, GitHub Pages landing site, local production build (Chromium).

### File-by-file check on main before work (PR #13 `21171fb`, PR #14 `dedb46a`)

| Item | Found |
| --- | --- |
| `src/marketplace/previews.ts` | exists; session cache, at most 4 downloads at a time, `clearPreviews()` |
| `src/marketplace/Marketplace.tsx` | `MarketplacePreview`, `IntersectionObserver` lazy loading, plugin contents overlay (designs/components/shaders), search and source inputs `className="input"`, `clearPreviews()` on manual sync |
| `src/styles/app.css` | `.mkt-card` padding 0, `.mkt-preview` 16:9, `.mkt-card-body`, `.mkt-preview-badge`, `.mkt-preview-contents`, `.page` smooth scroll, `.page.is-scrolling .design-card`, `.design-card-foot` wrap |
| `src/library/Library.tsx` | `CardPreview` pauses `StageSurface` offscreen and while `.page.is-scrolling`, wired in the page |
| `src/editor/accent.ts`, `src/editor/Inspector.tsx` | `applyAccentChange` recolours element colours; wired to Accent color `ColorField` |
| `src/styles/clock.css` | pulse/float/breathe/rotate `animation-iteration-count: infinite`; reduced-motion block only shortens toasts |

All eight fetched files matched `main` (head `662c70c`) by SHA-1; nothing needed restoring. Both PRs merged after the 1.3.6 tag (`bc07580`), so 1.3.7 includes them.

### Release 1.3.7

| Check | Result |
| --- | --- |
| Version | 1.3.7 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.7 section |
| Tag | `v1.3.7` at commit `47d4ab7` |
| Release workflow | Run `51179910167` on `windows-latest` completed with success; `Run Rust tests` 3 passed, `Run frontend tests` 31 files / 304 tests passed, build and publish succeeded |
| Latest | `releases/latest` → `v1.3.7`, not draft, not pre-release |
| Assets | Installer 2,755,980 bytes + `.sig` (448 bytes), MSI 3,596,288 bytes + `.sig` (448 bytes), `latest.json` (751 bytes) |
| `latest.json` | names version 1.3.7; installer URL answers HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200 |

### Marketplace preview checks

Local production build, Chromium.

| Check | 1600×900 | 1366×700 |
| --- | --- | --- |
| Designs end of grid | 51 cards, 51 preview stages, 0 placeholders, 0 errors; 51 Design badges; every preview 312×175 (16:9) | visible cards mount previews (3 at first); scrolling to the end of “flip” results showed all 5 stages |
| Search “flip” | 5 cards: Flip Studio Fern rgb(216,243,222), Indigo rgb(220,216,243), Lagoon rgb(216,239,243), Rose rgb(243,216,230), Flip Noir | same 5; screenshot of the first 3 |
| Plugins | Ambient Starter Kit: design preview + “1 design · 1 component”; Neon Shaders: “2 shaders”, names Neon Grid · Ink Flow, no shimmer | same |
| Installed | 1 row; search/source hidden | 0 cards, 0 inputs, 0 selects |

Screenshots `rel137-marketplace-designs-1600x900.jpg`, `rel137-marketplace-search-flip-1600x900.jpg`, `rel137-marketplace-plugins-1600x900.jpg`, `rel137-marketplace-search-flip-1366x700.jpg`, `rel137-marketplace-plugins-1366x700.jpg`, `rel137-marketplace-installed-1366x700.jpg`.

### Library, accent and animation checks

- Library: imported Aurora Grid was the last of 13 cards. 1366×700: card 342 px wide, 5 action buttons at left 15–167 px (Duplicate design, Export JSON, Rename, Delete, Add to collection), display picker at 203–327 px, all inside the card; card scrollWidth = clientWidth = 340; page and document horizontal overflow 0. 1600×900: card 311 px wide, actions 15–167 px, picker 172–295 px, inside. Footer uses `flex-wrap: wrap`. Screenshots `rel137-library-imported-card-1366x700.jpg`, `rel137-library-imported-card-1600x900.jpg`.
- Library scroll: `.page` `scroll-behavior: smooth`; scrollTop samples 942 → 939 → 790 → 604 → 489 → 474 → 469, then stayed at 469 (no jump); `.page.is-scrolling` present during the scroll and removed after; visible previews `data-play="false"` while scrolling and `true` after; offscreen previews paused.
- Accent color on preset Midnight: #FFB86B → #4FC3F7 changed seconds and glow from rgb(255,184,107) to rgb(107,209,255) and rule tint from rgba(255,184,107,0.55) to rgba(107,209,255,0.55); background gradient stayed `radial-gradient(circle, rgb(13, 23, 48) 0%, rgb(6, 11, 24) 50%, rgb(1, 2, 4) 100%)`. Screenshots `rel137-studio-accent-before-1600x900.jpg`, `rel137-studio-accent-after-1600x900.jpg`.
- Pulse: `animation-name: fsc-pulse`, `iteration-count: infinite`, state running. Studio after 6.2 s: transform scale 1.00155 → 1.03452 between samples. Present after 6.37 s: scale 1.00009 → 1.05401. Screenshots `rel137-studio-pulse-after5s-1600x900.jpg`, `rel137-present-pulse-after5s-1600x900.jpg`.
- Float: `animation-name: fsc-float`, infinite, running. Studio after 5.2 s: translateY −11.37 → −4.47 px. Present after 5.28 s: −5.88 → −11.99 px. Screenshots `rel137-studio-float-after5s-1600x900.jpg`, `rel137-present-float-after5s-1600x900.jpg`.

### Docs and site

- Landing site `gh-pages` commit `27c4481`: “New in 1.3.7” section with four cards, nav link, version 1.3.7 in hero, feature and download copy. Live page shows “New in 1.3.7” (2) and “Version 1.3.7” (3).
- `CHANGELOG.md`: 1.3.7 section. `docs/WINDOWS.md`: “Marketplace previews, library and Studio fixes (1.3.7)”, “Windows smoke-test checklist for 1.3.6 and 1.3.7”, and manual checklist items 16–19. README: tests badge 304, 1.3.7 verification bullet, release facts, not-verified note, website badge kept. Engineering records updated.

Checks: `tsc --noEmit` pass, `vitest run` 31 files / 304 tests pass locally, `npm run build` pass, Rust tests 3 passed (CI), frontend tests 304 passed (CI), marketplace validator pass (53 submissions), validator self-test pass, repo-wide search for internal host names clean.

Not verified (Windows PC only): installed 1.3.7 app, previews inside the Windows webview, smooth scrolling and card fit in the installed app, Accent color and looping animations in the installed app and on a native full-screen clock window, updater receiving 1.3.7, plus the earlier Windows-only items. A short smoke-test checklist for 1.3.6 and 1.3.7 is in `docs/WINDOWS.md`.

## Cycle 1.3.6 — release verification (2026-12-22 UTC)

Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, release v1.3.6, GitHub Pages landing site, local production build (Chromium).

### File-by-file check on main before work (PR #8, `4ce4dfe`)

| Item | Found |
| --- | --- |
| `src/components/ui.tsx` | `ColorField` uses `btnRef`, `popRef`, `useLayoutEffect`, `pos` and `createPortal` into `document.body` |
| `src/styles/app.css` | `.colorfield-pop` with `position: fixed; z-index: 400; width: min(15rem, calc(100vw - 1rem)); max-height: calc(100vh - 1rem); overflow-y: auto;` and `.mkt-tabs` rules |
| `src/marketplace/Marketplace.tsx` | `KindFilter = 'design' | 'plugin' | 'installed'`, three Segmented tabs with counts, no "all" kind filter |

All three matched `4ce4dfe` by SHA-1; nothing needed restoring. `4ce4dfe` is an ancestor of the 1.3.5 tag (`e314f34`), so the 1.3.5 tag already contained PR #8.

### Release 1.3.6

| Check | Result |
| --- | --- |
| Version | 1.3.6 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; CHANGELOG 1.3.6 section |
| Tag | `v1.3.6` at commit `bc07580` |
| Release workflow | Run `51175023898` on `windows-latest` completed with success; `Run Rust tests` 3 passed, `Run frontend tests` 30 files / 299 tests passed, build and publish succeeded |
| Latest | `releases/latest` → `v1.3.6`, not draft, not pre-release |
| Assets | Installer 2,754,197 bytes + `.sig`, MSI 3,596,288 bytes + `.sig`, `latest.json` |
| `latest.json` | names version 1.3.6; installer URL answers HTTP 206 to a 1024-byte range request; MSI HTTP 200; release page HTTP 200 |

Two earlier runs failed at the new frontend test step and were fixed: `51171611533` (CRLF in `tests/regressions.test.ts` on the Windows checkout, fixed in `0dfd203`) and `51173018430` (`tests/theme-palettes.test.ts` from PR #11; the 28 themed designs in seven families had identical palettes; recoloured and catalog rebuilt in `360868f`).

### Colour popover check

Local production build, Chromium. Every open popover was a direct child of `body`, `position: fixed`, `z-index: 400`.

| Viewport | Button | Button top / bottom | Popover left / top / right / bottom | Inside viewport | Above button |
| --- | --- | --- | --- | --- | --- |
| 1600×900 | Background colour | 505.3 / 538.9 | 1346.4 / 544.9 / 1586.4 / 721.2 | yes | no (room below) |
| 1600×900 | Minute colour | 831.6 / 865.2 | 1336.4 / 649.6 / 1576.4 / 825.9 | yes | yes |
| 1366×700 | Background colour | 505.3 / 538.9 | 1102.4 / 323.3 / 1342.4 / 499.6 | yes | yes |
| 1366×700 | Minute colour | 631.6 / 665.2 | 1102.4 / 449.6 / 1342.4 / 625.9 | yes | yes |
| 390×844 | Background colour | 505.3 / 538.9 | 136.4 / 544.9 / 376.4 / 721.2 | yes | no (room below) |
| 390×844 | Minute colour | 775.6 / 809.2 | 126.4 / 593.6 / 366.4 / 769.9 | yes | yes |
| 1366×160 | Minute colour | 103.6 / 137.2 | 1102.4 / 8 / 1342.4 / 152 | yes | no (room below; scrolling) |

Short window 1366×160: `max-height: 144px`, `overflow-y: auto`, scrollHeight 172, clientHeight 142, `scrollTop` set to 60 stopped at 30 — the popover scrolls. At 390×844 the Studio panels overlap; the portal opens above them.

Screenshots `docs/screenshots/rel136-popover-1600x900.jpg`, `rel136-popover-bg-1366x700.jpg`, `rel136-popover-1366x700.jpg`, `rel136-popover-bg-390x844.jpg`, `rel136-popover-390x844.jpg`, `rel136-popover-short-1366x160.jpg`.

### Marketplace tabs check

1600×900, local production build, Chromium. Initial tabs: `Designs (51)`, `Plugins (2)`, `Installed (0)`.

| Tab | Cards | Badges | Search / source filter | Check |
| --- | --- | --- | --- | --- |
| Designs | 51 | 51 Design, 0 Plugin | present; placeholder "Search designs…"; sources All sources, Official Fullscreen Clock | search "Aurora" → 5 cards, all Design; source official → same 5; clear → 51 |
| Plugins | 2 | 2 Plugin, 0 Design | present; placeholder "Search plugins…" | search "Neon" → 1 card (Neon Shaders) |
| Installed (before) | 0 | — | hidden (0 inputs, 0 selects) | installed section says "Nothing installed yet" |
| Installed (after install) | 0 | — | hidden | one row (Aurora Grid); tab count `Installed (1)` |

Installed Aurora Grid from the Designs tab: the card changed to Uninstall and the tab went from `Installed (0)` to `Installed (1)`. Screenshots `docs/screenshots/rel136-marketplace-designs.jpg`, `rel136-marketplace-plugins.jpg`, `rel136-marketplace-installed-empty.jpg`, `rel136-marketplace-installed.jpg`.

### Guard test and CI

`tests/merged-code-guard.test.ts`: 4 tests (PR #5/#6 schema, PR #7 dedupe, PR #8 popover/tabs, workflow order `cargo test` → `npm test` → build). Release run log confirms `✓ tests/merged-code-guard.test.ts (4 tests)` and `Test Files 30 passed (30)`, `Tests 299 passed (299)`.

### Docs and site

- Landing site `gh-pages` commit `a6aac56`: "New in 1.3.6" section with two cards (colour picker stays on screen; Marketplace tabs), nav link, version 1.3.6 in hero, feature and download copy. Live page checked.
- `CHANGELOG.md`: 1.3.6 section (popover, tabs, palette fix). `docs/WINDOWS.md`: "Colour picker and Marketplace tabs (1.3.6)" and checklist items 14–15. README: 1.3.6 verification bullet, tests badge 299, website badge kept. Engineering records updated. Docs and records pushed by explicit file list.

Checks: `tsc --noEmit` pass, `vitest run` 30 files / 299 tests pass locally, `npm run build` pass, Rust tests 3 passed (CI), frontend tests 299 passed (CI), marketplace validator pass (53 submissions), validator self-test pass, repo-wide search for internal host names clean.

Not verified (Windows PC only): installed 1.3.6 app, popover on a real Windows webview and touch screen, installed-app Marketplace tab flow, migration of a real 1.3.3 install, `open_in_studio` across real clock windows, updater receiving 1.3.6, tray, shortcuts, native clock windows, multi-monitor, sleep/resume; real microphone input.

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
