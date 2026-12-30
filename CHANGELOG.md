# Changelog

Notable changes to Fullscreen Clock. Published builds, installers and `latest.json` live at
<https://github.com/Nom-nom-hub/fullscreen-clock/releases>. The Windows app updates itself from
the newest published release.

## 1.14.1 — 2026-12-30

**Help links now open in your browser in the Windows app.**

### Fixed

- **Help links did nothing in the installed Windows app.** The Help page showed normal new-window links, but the Tauri WebView has no handler for a new window, so a click was swallowed. The desktop app now registers the Tauri opener plugin and opens the guide link in the default browser. The capability allows only `https://github.com/Nom-nom-hub/fullscreen-clock` URLs over https; no `mailto:`, other hosts or arbitrary paths.
- **One shared helper for outbound links.** `src/services/externalLink.ts` detects the Tauri runtime, opens only the exact repository URL scope with the opener and cancels the WebView click only when it hands the link to the browser. A normal browser tab keeps the default link behaviour. Every link keeps its `<a href>` so keyboard, middle click and copy link still work. Help is the only outbound link in the app; all six guide links use the helper.

### Tests

- **New `tests/rel115.test.tsx` (7 tests):** exact Help URLs and anchor markup, Tauri runtime opens each URL with the opener and prevents default, browser keeps default and never calls the opener, the old `__TAURI__` marker alone is not treated as the Tauri v2 runtime, the https repository allowlist rejects wider and non-https URLs, disallowed URLs are not opened and default is not prevented, every external link in the app uses the helper, and the Cargo, Rust, npm and capability wiring is present with the tight scope.
- **Full suite:** 56 files / 607 tests pass. `npx tsc --noEmit` passes. `npm run build` passes. Host-name scan is clean.
- **Browser check:** Help page in Chromium at 1440 and 390 px, dark and light, looks the same, links are normal anchors and the console has no errors. The opener can only be tested on a real Windows PC; Rust CI and Release CI build the new plugin and capability on Windows.

### Notes

- **Unsigned installer unchanged.** No code signing. The 1.14.1 setup and MSI are unsigned; SmartScreen shows the usual warning.
- **Still needs a real Windows PC:** click each Help link in the installed 1.14.1 app and confirm it opens in the default browser, plus the 1.14.0 checks in `docs/WINDOWS.md`.

## 1.14.0 — 2026-12-30

**Weather units that follow the switch, a Help page, and design switching from the keyboard.**

### Added

- **Help page.** A new Help item in the sidebar (and the `?` key outside a text box) explains how to build a design, go fullscreen, use displays, playlists, backups and keys in plain words, with a link to the full guide for each area.
- **Switch designs from the keyboard in Clock Mode.** `Ctrl+Right` and `Ctrl+Left` move to the next or previous design, or the next or previous item in a playlist. Both keys are listed in Settings → Shortcuts and can be changed there. A manual step clears at the next playlist rotation or day-window boundary.
- **`docs/HELP.md`** with the same plain guide as the in-app page.

### Fixed

- **Celsius / Fahrenheit switch.** The unit chosen in Settings → Weather now drives every Weather element, including built-in presets and saved designs, on desktop and in the browser. The element used to read a separate per-element `units` value that Settings never changed, so presets stayed on Celsius. The per-element field is removed; the app-wide unit is the single source of truth. Weather cards, summaries and refresh messages use the same conversion and rounding helpers.
- **Multi-display follow-up (old PR #28 findings).** Open clock windows follow their recorded display identity; when that display is gone they fall back to the primary display instead of the old slot, and an orphaned clock closes rather than stacking on the primary clock. Windows are attributed to the right display by `displayKey`, including the settings window list and day/night schedule. Saved overrides follow the identity key. A failed display lookup no longer leaves a synthetic display in the saved setup. A late display lookup cannot undo a newer topology. Display reconciliation now runs on every refresh unless "Follow displays automatically" is off, and saved-window/design changes are picked up without a monitor change. A temporary fallback assignment is removed when the missing display returns unless the user chose **Keep this**. Playlists take precedence over a design assignment on the same display, and design dedupe remaps parked display targets.
- **Video import safety and previews (old PR #20/#22 findings).** Picked video imports now mark the import active and guard the exact asset id before the file is visible to cleanup, on desktop and in the browser. Visited Library previews unmount when far offscreen. Present mode shows a loading screen with a working Esc and fullscreen-exit handler while the Clock Mode chunk loads. The dark-theme danger button hover keeps white text. Saved image URLs are trimmed like video URLs.
- **Older review triage.** The unreviewed PR #28, #22, #21 and #20 bot findings are checked one by one in `engineering/quality-report.md`; fixed items have regressions and stale or declined items have a one-line reason.

### Tests

- **New `tests/rel114.test.tsx` (17 tests):** weather conversions, fetch/format with the chosen unit, Weather element rendering with app setting vs per-element config, Help page content and access, Clock Mode next/previous shortcuts, temporary fallback cleanup and accepted fallback, playlist precedence, parked design remap, window identity matching, URL trimming, Rust placement invariants and import guards.
- **New Rust tests (4):** `resolve_display_index` covers identity following a moved display, missing identity falling back to primary (not the old slot), legacy slot windows, and empty monitor lists.
- **Full suite:** 55 files / 600 tests pass. `npx tsc --noEmit` passes. `npm run build` passes. Host-name scan is clean.

### Notes

- **Unsigned installer unchanged.** No code signing. The 1.14.0 setup and MSI are unsigned; SmartScreen shows the usual warning.
- **Still needs a real Windows PC:** WebView2 clock window placement and overlap on real monitors, global shortcuts, native fullscreen exit, installed updater and the unsigned SmartScreen warning.

## 1.13.0 — 2026-12-23

**Backup and restore.** One file carries the whole setup, a preview shows what it holds before anything changes, a small capped set of automatic safety copies keeps you covered, and every restore repairs itself.

### Added

- **Full backup in one file.** Settings → Storage exports one `.fscbackup` file with designs, collections, playlists, per-display setup and display identities, settings, alarms and timers. The file uses the same envelope rules as `.fsc`: clear name (`Fullscreen Clock backup YYYY-MM-DD`), app version, schema version (4) and a canonical SHA-256 checksum. The panel shows a plain summary of what is inside and the file size before export. Desktop writes to `Documents\FullscreenClock\Exports\`; the browser downloads it. Built-in presets are left out. One file can be up to 72 MB.
- **Preview, then restore.** Drop a backup on Settings → Storage or press **Choose file…**. The restore preview shows the backup name, when it was made, app version, schema version, file size, what it holds, how many designs are new to the library, and whether the checksum is valid (`Checksum verified`, `Checksum mismatch` or `Checksum missing`). A newer-schema backup, a newer format, a damaged file or a file that is not a backup gets a plain warning and cannot be restored. Choose **Replace everything** or **Merge** (adds missing designs by id or name, keeps current settings, alarms, collections, playlists, displays and timers). Nothing changes until you confirm. Design files and older backup bundles still open the existing import preview.
- **Restores repair themselves.** Missing design and playlist links are dropped from collections, favourites, version history, the default design, per-display assignments, playlists, day/night schedules, parked displays and saved windows; empty playlists are dropped. A one-line note above the backup list reports what was removed, for example “Removed 2 missing design links and 1 empty playlist.” Displays follow the 1.12.0 rule: missing displays stay parked and the primary display gets the safe default with the one-line fallback notice and **Keep this**. A **Before restore** safety copy is taken before every replace, merge or safety-copy restore.
- **Automatic safety copies with a hard cap.** Copies run on a timer while the app is open; Settings shows date and time, reason, design count and size, with one-click **Restore** and delete on each row. Count (`Copies to keep`, 1–50, default 10) and total size (`Total size cap`, 1–500 MB, default 50 MB, saved as `settings.backups.maxTotalMB`) cap the set. The oldest copy is removed first and the newest is always kept. The browser stores copies in this browser’s own local storage and Settings says so plainly; the Windows app stores them in the `backups` folder under app data and `create_backup` prunes the folder by count and total size. If the saved state cannot be read at start, the newest readable copy is restored automatically.
- **State schema v4.** `STATE_SCHEMA_VERSION` is 4 with the `backups-v4` migration marker, `settings.backups.maxTotalMB` and a saved timer snapshot (stopwatch, countdown, pomodoro) that now travels in the state, safety copies and full backups. v3 saves load through the migration, keep their settings and write schema 4 on the next save; old backups without timers get the default timer snapshot.
- **`docs/BACKUPS.md`** with the file format, preview, replace vs merge, repair rules, safety copy caps, schema v4 and the Windows-only checks. `docs/UPDATES.md` has a “What is new in 1.13.0” section; `docs/WINDOWS.md` has a 1.13.0 checklist. The landing page has a “New in 1.13.0” section.

### Tests

- **New `tests/rel113-backup.test.ts` (15 tests):** backup contents, envelope and checksum, preview counts and new-vs-existing designs without changing state, checksum mismatch and missing checksum, newer-schema refusal, corrupt and foreign files, damaged designs list, replace round-trip with safety copy and timers, merge keeping current setup, repair of missing designs/playlists/displays with the 1.12 fallback and one-line note, parked/override cleanup, pruning by count and total size (helpers and browser adapter), v3 → v4 migration and cap clamping, timer sanitising and restore from a safety copy, and source/docs/Rust wiring.
- **Full suite:** 54 files / 583 tests pass. `npx tsc --noEmit` passes. `npm run build` passes. Host-name scan is clean.
- **Look checks in the browser build:** backup panel, restore preview and confirmation at 1440×900 and 1280×800, dark and light; safety copies list and corrupt-file warning. No horizontal overflow; no cramped panels; export, choose file, drop, back up now, one-click restore, replace confirm and corrupt warning all worked. One spacing tweak to the restore modal so the confirmation fits at 1280×800 without an 8 px inner scroll.
- **Screenshots:** `docs/screenshots/rel113-*.png` (backup panel, restore preview, confirmation in dark and light at 1440×900 and 1280×800; safety copies and corrupt warning).

### Notes

- **Unsigned installer unchanged.** No code signing. The 1.13.0 setup and MSI are unsigned; SmartScreen shows the usual warning.
- **Still needs a real Windows PC:** native file picker and drag-and-drop in WebView2, export via `write_export`, the on-disk `backups` folder pruning by count and total size, a real 1.12.0 → 1.13.0 install with schema v4 save, and the updater over 1.12.0. See the 1.13.0 section of `docs/WINDOWS.md`.

### Shipped

- **PR #29 merged** to `main` at `c5a59467bacc119d656777d27167f6980971b9d3`; PR checks run `51369792077` (`windows`) succeeded through `Run Rust tests`, `Run frontend tests`, `Typecheck` and `Build app and installers` (including the Tauri bundle) before merge. Temporary PR checks, import and landing helper workflows are removed from `main` in `a8b34124664ff0caa988e3d4ac0ac921ee98d06c`; the `release/1.13.0` branch was used for the single PR. Release run `51371324970` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`. Tag `v1.13.0` is at `c5a59467bacc119d656777d27167f6980971b9d3`.
- **Assets:** `Fullscreen.Clock_1.13.0_x64-setup.exe` 2,881,320 bytes + `.sig` 452 bytes; `Fullscreen.Clock_1.13.0_x64_en-US.msi` 3,747,840 bytes + `.sig` 452 bytes; `latest.json` 759 bytes, version `1.13.0`, `pub_date` 2026-12-23T15:44:00.483Z. All asset URLs returned HTTP 200. `releases/latest` is `v1.13.0`, published 2026-12-23T15:44:07Z, not a draft and not a pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commit `5496f4246eed426578f1764864ecda0567a175af` “Landing site: New in 1.13.0”, authored `Teck`. The live page at 1600×900 and 1280×800 shows the hero `Version 1.13.0`, the nav link “New in 1.13.0”, the four “New in 1.13.0” cards (one full backup, preview and choose, capped safety copies, self-repair) and no horizontal overflow. Screenshots: `docs/screenshots/rel113-landing-1600.png`, `rel113-landing-1600-new113.png` and `rel113-landing-1280-new113.png`.
- **Tests in CI:** Rust tests passed; frontend suite 54 files / 583 tests; Windows build and installer bundle passed. Local checks were the same frontend suite, `npx tsc --noEmit`, `npm run build` and a clean host-name scan of the repository, docs, app and screenshots.

## 1.12.0 — 2026-12-23

### Added

- **Stable display identity.** Each display is remembered by its name, native size and position in the virtual desktop, not its slot number. Undock and redock, port swaps, reordering and resolution changes keep a design or playlist on the same physical display and never move it to a different monitor.
- **Live display changes.** The app reconciles on focus, resize, visibility, orientation, the desktop `displays-changed` event, a 3-second timer and manual refresh. Add, remove, hot-plug and resolution changes re-place clocks, playlists and the screensaver: one clock per display, no overlaps, no empty display and no off-screen clock. A missing display has its design or playlist parked and restored when the display returns; a display that changes size keeps its assignment by its unique name.
- **Displays section.** Settings → Display lists one row per connected display with its real name, native size, scaling, assignment, clock tone, always-on-top and, in the Windows app, open/close clock actions. Saved displays that are not connected get a dashed row with a **Not connected** badge, what is parked and a **Forget** action. The browser lists preview displays only with `?previewDisplays=N`.
- **One-line fallback with Keep this.** A saved setup that only points at missing displays falls back to `defaultDesignId` (or the first design) on the primary display and shows one line above the page with **Keep this**. Keeping accepts the fallback, clears the parked and missing-display setup and acknowledges that situation so the notice does not repeat. A missing saved clock window also warns once. When the display returns, the parked setup is restored and the notice clears.
- **Honest Windows degradation.** If the display API fails or returns an empty list, the Rust shell and the web layer fall back to the primary display instead of failing. The Rust shell adds canonical display keys with position, a 2-second monitor watcher that emits `displays-changed`, clock-window matching by `displayKey` identity, reposition-to-primary for missing displays and unit tests for identity and fallback naming.
- **State schema v3.** `settings.monitors` gains `knownDisplays`, `parked`, `fallbackNotice` and `fallbackAck`. A v2 save migrates to v3 with the `displays-v3` marker; old slot and name+size keys are mapped to identities on reconcile and a save round-trip keeps the new fields.
- **`docs/DISPLAYS.md`** with identity, live re-placement, fallback, schema and Windows-only checks.

### Tests

- **New `tests/rel112-displays.test.ts` (22 tests):** identity fingerprints and reordered matching, legacy name + size and slot keys, resolution-change name fallback, redock parking and restore, playlist parking, hot-plug re-placement with non-overlap/inside-bounds checks, mirrored display de-duplication, browser preview placement, missing-display fallback and **Keep this** acknowledgement, missing saved-window notice, Forget, v2 → v3 migration, v3 save round-trip, keyed care/day-night/override migration and Rust/UI wiring markers.
- **Full suite:** 53 files / 568 tests. `npx tsc --noEmit` and `npm run build` pass; marketplace validator reports 53 submissions valid and the validator selftest passes.
- **Look checks:** Displays section with two connected displays and one saved-but-not-connected display, fallback notice, dark and light, at 1440×900 and 1280×800 in Chromium. No horizontal overflow, no cramped controls, no dead buttons. Screenshots: `docs/screenshots/rel112-*.png`.

### Notes

- **Unsigned installer unchanged.** No code signing. Windows SmartScreen still warns on first run.
- **Left for a real Windows PC:** see the 1.12.0 section in `docs/WINDOWS.md` for real hot-plug/dock/undock and resolution changes with native clock windows open, real monitor names and mixed DPI, the shell's monitor watcher and `displays-changed` delivery, native repositioning by identity, display API failure fallback, screensaver across missing displays and Explorer/SmartScreen behavior. Rust tests, the Windows build, installer, MSI and updater files run in Release CI only.

### Shipped

- **PR #28 merged** to `main` at `0bb8b4af4893a32804daa163620a9fd4835de1d3`; Windows PR checks run `51343873826` (`windows`) succeeded through `Run Rust tests`, `Run frontend tests`, `Typecheck` and `Build app and installers` (including the Tauri bundle) before merge. Temporary PR checks, import and landing helper workflows are removed from `main`; the `release/1.12.0` branch is deleted. Release run `51345858789` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`. Tag `v1.12.0` is at `f6414a54d02256f74de991e4fd191285ab467c92`.
- **Assets:** `Fullscreen.Clock_1.12.0_x64-setup.exe` 2,875,624 bytes + `.sig` 452 bytes; `Fullscreen.Clock_1.12.0_x64_en-US.msi` 3,739,648 bytes + `.sig` 452 bytes; `latest.json` 759 bytes, version `1.12.0`, `pub_date` 2026-12-23T13:43:03.078Z. All asset URLs returned HTTP 200. `releases/latest` is `v1.12.0`, published 2026-12-23T13:43:08Z, not a draft and not a pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commit `8fc42af3109f4da2e2221f663ee225c333d9721c` “Landing site: New in 1.12.0”, authored `Teck`. The live page at 1600×900 and 1280×800 shows the hero `Version 1.12.0`, the nav link “New in 1.12.0”, the four “New in 1.12.0” cards (display identity, live one-clock placement, Displays section, safe fallback) and no horizontal overflow. Screenshots: `docs/screenshots/rel112-landing-1600.png`, `rel112-landing-1600-new112.png` and `rel112-landing-1280-new112.png`.
- **Tests in CI:** Rust tests passed (16 test functions); frontend suite 53 files / 568 tests; Windows build and installer bundle passed. Local checks were the same frontend suite, `npx tsc --noEmit`, `npm run build`, marketplace validator (53 valid), validator selftest and host-name scan.

## 1.11.0 — 2026-12-23

### Added

- **One-file `.fsc` share.** Library → **Share** exports one design, a collection or a whole monitor playlist as one `.fsc` file with a clear name, app version, design schema version and a SHA-256 checksum. Video files travel inside; built-in presets travel as copies. The playlist panel has its own **Share** button that keeps playlist order, shape, rotation and day windows.
- **Drag-and-drop install with preview.** Drop a `.fsc` file on the Library window (or use **Import** / **Paste**) to see a preview card with the share kind, app version, schema version, “Checksum verified”, name-clash choices and a confirm button. Broken, foreign, oversized and newer-schema files get a plain-language error dialog, and nothing in a file is ever executed. Unknown extra fields are ignored when the checksum is valid.
- **Clipboard sharing.** **Share → Copy as text** copies the full `.fsc` document for a chat or email. **Paste** reads the clipboard or accepts pasted text and runs the same preview and confirm flow. A blocked or stalled clipboard shows a plain message and never leaves the dialog stuck.
- **Prepare for marketplace.** A package action on each design card validates the submission with the same rules as the marketplace workflow (against the existing `marketplace/submissions/designs/<id>.json` layout), generates a 1200×675 `preview.png`, and writes `<id>/designs/<id>.json`, `<id>/preview.png` and `<id>/catalog-entry.json` under `Documents/FullscreenClock/Marketplace`. The dialog lists every problem and says when validation passes; the browser build validates live and downloads the three files.
- **Windows `.fsc` file association.** The Windows bundle registers `.fsc`, handles a path passed at launch and forwards the path from a second launch through the single-instance plugin, landing the Library on the install confirm. Rust unit tests cover argument parsing, extension checks and the PNG signature.
- **First-run polish.** A fresh Library shows a welcome card with one clear next step above the presets; search/filter and no-design empty states have a designed panel with real actions instead of a dead end.
- **`docs/SHARING.md`** with the format, export/install flow, clipboard, marketplace package, Windows association and limits.

### Tests

- **New `tests/rel111-sharing.test.ts` (19 tests):** SHA-256/canonical JSON, sealed envelope contents, export/import round-trips for a design, collection and playlist (order, shape, rotation, day windows), checksum mismatch and missing checksum rejection, unknown-field tolerance, newer format/schema refusal, plain bad-file errors, clipboard round-trip plus blocked/empty clipboard errors, marketplace package passing the real `marketplace/scripts/lib.mjs` validator, built-in name/id/semver/hostile-content rejection, PNG preview fallback, `.fsc` file checks and the live/startup open handshake.
- **Full suite:** 52 files / 546 tests. `npx tsc --noEmit` and `npm run build` pass; marketplace validator reports 53 submissions valid and the validator selftest passes.
- **Look checks:** first-run welcome card and empty states, Share dialog (design/collection/playlist), Paste dialog, install preview with a real rendered PNG preview, drag overlay, error dialogs (foreign, newer schema, checksum mismatch), Prepare for marketplace dialog and the installed Library at 1440×900, 1280×800 and 820×900 in dark and light. Real-browser copy → paste → install round-trip and playlist Share download were exercised in Chromium; clipboard read/write, downloads and dialog errors all worked. Screenshots: `docs/screenshots/rel111-*.png`.

### Notes

- **Unsigned installer unchanged.** No code signing. Windows SmartScreen still warns on first run.
- **Left for a real Windows PC:** Explorer double-click of a `.fsc` file after installer registration, launch-argument delivery in the installed Tauri app, second-instance forwarding to an already-running window, and the native `write_marketplace_package` folder write (including the Documents path). The Rust tests, Windows build, installer, MSI and updater files run in Release CI only; the browser flow cannot prove the Windows shell association.

### Shipped

- **PR #27 merged** to `main` at `d8ac197cc59eaca8e28aeaecbef1616a871ae357`; Windows PR checks run `51332643226` (`windows`) succeeded before merge. Temporary PR checks, import and landing helper workflows are removed from `main`; the `release/1.11.0` branch is deleted. Release run `51333807823` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`. Tag `v1.11.0` is at `8c2545089a91642abfbd3e139fdea26eb16b52e0`.
- **Assets:** `Fullscreen.Clock_1.11.0_x64-setup.exe` 2,868,609 bytes + `.sig` 452 bytes; `Fullscreen.Clock_1.11.0_x64_en-US.msi` 3,735,552 bytes + `.sig` 452 bytes; `latest.json` 759 bytes, version `1.11.0`, `pub_date` 2026-12-23T12:43:47.960Z. All asset URLs returned HTTP 200. `releases/latest` is `v1.11.0`, published 2026-12-23T12:43:53Z, not a draft and not a pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commit `81112f995d1eb0f70ca3c5c62c6388664725b518` “Landing site: New in 1.11.0”, authored `Teck`. The live page at 1600×900 and 1280×800 shows the hero `Version 1.11.0`, the nav link “New in 1.11.0”, the four “New in 1.11.0” cards (one `.fsc` file, drop/preview/confirm, copy/paste as text, marketplace + Windows + first-run) and no horizontal overflow. Screenshots: `docs/screenshots/rel111-landing-1600.png`, `rel111-landing-1600-new111.png` and `rel111-landing-1280-new111.png`.
- **Tests in CI:** Rust tests passed (14 test functions); frontend suite 52 files / 546 tests; Windows build and installer build passed. Local checks were the same frontend suite, `npx tsc --noEmit`, `npm run build`, marketplace validator (53 valid), validator selftest and host-name scan.

## 1.10.0 — 2026-12-23

### Added

- **Always-on care in Settings.** One new **Settings → Always-on care** section holds pixel shift, night dimming and screen off hours, with one row per display and real switches, time inputs and sliders. Values save as you change them and survive a restart.
- **Pixel shift for OLED and plasma panels.** On by default in fullscreen clock windows. Moves the whole clock by a small stepped amount once a minute around an eight-step loop, with a short glide and slight overscan so no edge shows. Each display gets its own step phase, so monitors never shift in sync. Settings: on/off and 2–20 px (default 6 px).
- **Night dimming per display.** Start and end times, a target dim amount (15–85%), a smooth ramp (0–60 minutes, clamped to half the window) and a warm colour-temperature layer. Overnight windows across midnight work. It dims any design in both themes.
- **Night dimming preview in Design Studio.** The moon button in the canvas toolbar shows the saved target dim and warmth over the canvas, with a pill such as `Night dimming preview · 60% dim · 80% warm`. It works even while the schedule is off, in dark and light themes.
- **Screen off hours per display.** Blanks the clock to black during the chosen hours (overnight windows work) and turns it back on by itself at the end time, including after sleep. Any mouse move or key shows the clock for a minute so it never traps the user; Esc always exits.
- **Wake and resume re-evaluation.** `TimeService.resync()` wakes clock subscribers at once on resume and focus return. Care schedules, the minute scheduler and playlist rotation re-evaluate immediately from the real wall clock instead of a stale timer. Desktop clock windows still refresh geometry and fullscreen state through the shell.
- **`docs/ALWAYS-ON.md`** with the schedules, ramp rules, safety behaviour, wake logic and measured long-run numbers.

### Performance

- **`TimeService` no longer runs a requestAnimationFrame loop for ordinary clocks.** One shared timer aligns to the next real second, 15-second or minute boundary; a frame loop runs only for subscribers under 100 ms (milliseconds display, smooth analog hands).
- **Progress elements no longer force layout every frame.** Removed the 250 ms tick and the `width` transition that restarted on each tick; progress now ticks at 1 s for countdowns, 15 s for day and 60 s for week/month/year, and animates `transform: scaleX()` on the compositor.
- **Ambient widgets share the time service** instead of each running a private interval. Always-on care checks on a 5-second boundary and keeps the same state object when nothing visible changed.
- **Measured in cloud Chromium (not the Windows app), 20 s idle, 1920×1080, video background + playlist + pulsing clock + progress:** idle CPU 3.84% → 0.81%, script 0.39% → 0.13%, layout 5.79 → 0.02 ms/s, layout count 1203 → 1, style recalc 8.0 → 0.76 ms/s, JS heap 7.5 MB → 5.4 MB. Method and limits are in `docs/ALWAYS-ON.md`.

### Fixed

- **Screen off never traps the user.** Even with a black clock, Esc exits or opens Studio, any input shows the clock for 60 seconds, and a note states when it will blank again. A screensaver window also exits on any input.
- **Schedules with equal start and end times stay off** instead of blanking or dimming all day, and Settings explains why.
- **Bad stored care values are clamped or reset** and keyed schedule maps replace old entries, so deleted display schedules cannot linger.

### Tests

- **New `tests/rel110-always-on.test.ts` (12 tests):** schedules across midnight, per-display fallbacks, night ramp maths including clamped ramps and opacity output, editor preview targets, the eight-step pixel shift cycle and independent display phases, screen-off stopping shift, fake-clock wake re-evaluation, `TimeService.resync()` after a sleep jump, playlist slot across a sleep jump, sanitize/clamp and settings persistence across an app restart.
- **Full suite:** 51 files / 527 tests. `npx tsc --noEmit` and `npm run build` pass.
- **Look checks:** Always-on care settings dark; clock night dimming in dark and light with a live video background and playlist; Studio night preview in dark and light; screen off veil and input peek in the browser. Screenshots: `docs/screenshots/rel110-settings-care-dark.png`, `rel110-clock-night-dim-dark.png`, `rel110-clock-night-dim-light.png`, `rel110-studio-night-preview.png`, `rel110-studio-night-preview-light.png`.

### Notes

- **Unsigned installer unchanged.** No code signing. Windows SmartScreen still warns on first run.
- **Left for a real Windows PC:** pixel shift, night dimming and screen off inside native Tauri clock windows and the Windows screensaver; the real Windows sleep/resume event across an overnight schedule boundary; long-run GPU/CPU and memory in the Tauri app; and the installed 1.10.0 update over 1.9.0. Rust tests and the Windows build run in Release CI only.

### Shipped

- **PR #26 merged** to `main` at `c74aea8896a69be48a968475519a9decf1c29cea`; Windows PR checks run `51319305700` (`windows`) succeeded before merge. Temporary PR checks, import and landing helper workflows are removed from `main`; the `release/1.10.0` branch is deleted. Release run `51320967739` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`. Tag `v1.10.0` is at `bbf94868f32cf4a677e572283a1082b93ffe0379`.
- **Assets:** `Fullscreen.Clock_1.10.0_x64-setup.exe` 2,842,477 bytes + `.sig` 452 bytes; `Fullscreen.Clock_1.10.0_x64_en-US.msi` 3,694,592 bytes + `.sig` 452 bytes; `latest.json` 759 bytes, version `1.10.0`, `pub_date` 2026-12-23T11:33:12.289Z. All asset URLs returned HTTP 200. `releases/latest` is `v1.10.0`, published 2026-12-23T11:33:17Z, not a draft and not a pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commit `d7423d07e4fe83b30fa5bca10e7c8f73448a9f21` “Landing site: New in 1.10.0”, authored `Teck`; Pages build `51320858090` succeeded. The live page at 1600×900 and 1280×800 shows the hero `Version 1.10.0`, the nav link “New in 1.10.0”, the four “New in 1.10.0” cards (pixel shift, night dimming, screen off hours, quieter long runs) and no horizontal overflow. Screenshots: `docs/screenshots/rel110-landing-1600.png`, `rel110-landing-new110.png` and `rel110-landing-1280.png`.
- **Tests in CI:** Rust tests passed (11 test functions); frontend suite 51 files / 527 tests; Windows build and installer build passed. Local checks were the same frontend suite, `npx tsc --noEmit`, `npm run build`, marketplace validator (53 valid), validator selftest and host-name scan.

## 1.9.0 — 2026-12-23

### Added

- **Responsive designs: one design for every screen shape.** Elements now carry layout rules per aspect class: **wide** (16:9 and wider), **square-ish** (4:3 and 16:10) and **portrait** (3:4 and taller). The design keeps its original canvas. A class without a rule scales and centers the design uniformly and never stretches it.
- **Studio → Layout → Responsive layout.** Select an element and use the shape tabs to pin it to center, edges or corners; scale with the shortest side, width or height; set min/max width and height; hide it on a shape; and keep it inside the safe area. Controls appear only when they matter. Each shape tab shows a small dot when a rule exists, and **Use automatic fallback** removes a rule.
- **Shape preview in Studio.** Wide, Square-ish and Portrait buttons switch the canvas preview and the safe-area guide. Only the Wide preview moves or resizes the base design; other shapes are preview-only and select elements by their resolved box.
- **Safe area per shape class.** Defaults are 4%/5% for wide, 5%/5% for square-ish and 5.5%/4.5% for portrait. Safe areas are on by default, editable in **Design → Safe area**, and the guide shows only while editing in Studio.
- **All 12 built-in presets ship with real rules** for wide, square-ish and portrait, including portrait tuning and ultrawide width scaling. Marketplace preset variants carry the same rules; marketplace items without rules use fallback scaling.
- **Design schema version 2.** Version 1 designs migrate when loaded without data loss and without invented rules. Import and export keep layout rules and safe areas. Bad, inverted or unknown rules are dropped or fixed and fall back safely.

### Fixed

- **Zero-length playlist windows.** A 09:00–09:00 window now matches nothing, and 00:00–00:00 covers the full day, instead of matching everything.
- **Fullscreen screensaver fallback on multi-display setups** now uses the per-display design assignment when the default design is missing.
- **Playlist midnight end time** shows 00:00 in the panel.
- **Library scroll** returns to the top when the search, filter or collection changes.
- **Marketplace dangling source filter** resets to All when the selected source disappears.
- **Settings rollbacks** restore the startup toggle, global shortcut and reset shortcut state when an operation fails; About now reads the schema version constant.

### Tests

- **New `tests/rel190-responsive.test.ts` (25 tests):** aspect-class boundaries, canonical viewports, safe areas and bad insets, fallback scaling, pins, width/height/shortest scaling, size limits, hide, px config scaling, bad rule sanitizing, schema 1→2 migration, export/import round trip, all 12 built-ins at all five shapes and marketplace design validation.
- **New `tests/rel190-defects.test.ts` (3 tests):** zero-length playlist windows, dangling marketplace source and settings rollback behavior.
- **Full suite:** 50 files / 515 tests. `npx tsc --noEmit`, `npm run build`, marketplace validator (53 valid), validator selftest and host-name scan pass.
- **Look checks:** real renders at 1920×1080, 2560×1080, 1080×1920, 3840×2160 and 1680×1050 in dark and light for all 12 presets, plus four marketplace designs at the same shapes. Studio wide, square-ish and portrait previews and the Layout controls were checked in the browser. Screenshots: `docs/screenshots/rel190-sheet-*.jpg`, `rel190-mkt-sheet-*.jpg` and `rel190-studio-*.png`.

### Notes

- **Unsigned installer unchanged.** No code-signing changes. Windows SmartScreen still warns on first run.
- **Left for a real Windows PC:** a native SQLite upgrade over 1.8.0, checking responsive rendering inside real Tauri clock windows and the Windows screensaver, and the installed 1.9.0 updater flow. Rust tests and the Windows build run in Release CI only.

### Shipped

- **PR #25 merged** to `main` at `9212f46096744c9e15739ee9285e08f97ce912eb`; Windows PR checks run `51306713052` (`windows`) succeeded before merge, and Marketplace run `51306712975` succeeded. Temporary PR checks, import and landing helper workflows are removed from `main`; the `release/1.9.0` branch is deleted. The first Release run `51307919362` passed Rust tests, frontend tests and the Windows build, then failed at `Publish release`; after the workflow notes and publish error capture were updated, Release run `51309059693` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`. Tag `v1.9.0` is at `c195d24f6ed846bb686bfa54f8dcb81eb17a6f86`.
- **Assets:** `Fullscreen.Clock_1.9.0_x64-setup.exe` 2,836,690 bytes + `.sig` 448 bytes; `Fullscreen.Clock_1.9.0_x64_en-US.msi` 3,690,496 bytes + `.sig` 448 bytes; `latest.json` 751 bytes, version `1.9.0`, `pub_date` 2026-12-23T10:31:07.139Z. All asset URLs returned HTTP 200; the installer range request returned HTTP 206. `releases/latest` is `v1.9.0`, published 2026-12-23T10:31:15Z, not a draft and not a pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commits `36e0813678beb82f59c9c586a619a0a3797159dc` “Landing site: New in 1.9.0” and `1e407eaeb800da515ef725e1016b223d91c26f62` “Landing site: 1.9.0 copy”, authored `Teck`. The live page at 1600×900 and 1280×800 shows the hero `Version 1.9.0`, the three “New in 1.9.0” cards, no `1.7.2` text and no horizontal overflow. Screenshots: `docs/screenshots/rel190-landing-1600.png`, `rel190-landing-1280.png` and `rel190-landing-cards-1600.png`.
- **Tests in CI:** Rust tests passed (11 test functions); frontend suite 50 files / 515 tests; Windows build and installer build passed. Local checks were the same frontend suite, `npx tsc --noEmit`, `npm run build`, marketplace validator (53 valid), validator selftest and host-name scan.

## 1.8.0 — 2026-12-23

### Added

- **Design playlists on a monitor.** A playlist has a name, an ordered list of design ids and a shape: rotate every 1, 5, 10, 15, 30 or 60 minutes, or follow the day with a local time window for each design. Playlists live in app state with `schemaVersion: 2`, a `playlists-v1` migration and SQLite `state_extra` storage, so they survive a restart and an update.
- **Display assignment.** Settings → Display has one picker per monitor for a design or a playlist. It now shows for a single display too. Clock Mode and the screensaver follow the playlist; a playlist takes the place of the design and day/night schedule on that display.
- **Library → Playlists panel.** Create, rename, reorder, add or remove designs, delete, and preview the next design. Uses the existing look and tokens.
- **Safe playlist behaviour.** Deleted designs are skipped, a restart resumes the saved slot, a one-design playlist behaves like a fixed design, and the rotation timer stops when the clock window closes. Playlist changes cross-fade with the previous design kept underneath and the live clock time.

### Tests

- **New `tests/rel180-playlists.test.ts` (12 tests):** rotation timing under a fixed clock, day-window boundaries including midnight and wrapped windows, deleted design skip, playlist priority for effective design/screensaver, sanitizing, store persistence round-trip, migration from a 1.7.2 save and the timer-stop close guard. Rust `db.rs` adds a playlists/schema-version reopen test.
- **Full suite:** 48 files / 487 tests. `npx tsc --noEmit`, `npm run build`, marketplace validator (53 valid), validator selftest and host-name scan pass.
- **Look checks:** Library playlist panel and Settings → Display screenshots at 1440×900 and 1280×800 in dark and light; real browser run rotated a 1-minute playlist twice on a display (Minimal → Midnight → Studio), with two-stage cross-fade and correct clock time, then resumed at Studio after reload. Screenshots in `docs/screenshots/rel180-*.png`.
- **Left for a real Windows PC:** a native SQLite upgrade over 1.7.2, playlist rotation inside real Tauri clock windows and the Windows screensaver, and the installed 1.8.0 updater flow.

### Shipped

- **PR #24 merged** to `main` at `b68af2a0b1df13ad7906ee385aa098efa262a53d`; Windows PR checks run `51292576561` (`windows`) succeeded before merge. Temporary PR checks and landing helper workflows removed from `main`; `release/1.8.0` branch deleted. Release run `51293497416` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`.
- **Assets:** `Fullscreen.Clock_1.8.0_x64-setup.exe` 2,832,163 bytes + `.sig` 448 bytes; `Fullscreen.Clock_1.8.0_x64_en-US.msi` 3,686,400 bytes + `.sig` 448 bytes; `latest.json` 751 bytes version `1.8.0`. `releases/latest` is `v1.8.0`, published 2026-12-23T09:12:24Z, not a draft and not a pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commit `38ea59e7a7ada5447c1b4c3e62922ca5a91ff482` “Landing site: New in 1.8.0” authored `Teck`; live page checked at 1600×900 and 1280×800 shows hero `Version 1.8.0`, “New in 1.8.0” twice and the playlist feature card, with no horizontal overflow. Screenshots: `docs/screenshots/rel180-landing-1600.png` and `rel180-landing-1280.png`.

## 1.7.2 — 2026-12-23

### Fixed

- **Light theme contrast.** Light-theme accent, accent-strong, danger, muted text and ok tokens are darker, with softer accent and danger fills to match; the light primary button gradient is darker and dark danger hover text uses the readable ink. Text, labels, badges and helper text in the light theme are easier to read.
- **Focus rings are visible again.** A global `:focus-visible` rule keeps a clear ring on primary buttons, range sliders, selected cards and other controls that set their own shadow. The Word Clock palette glyph label uses `PAST` so it is not clipped.
- **Correct version in About.** Settings → About reads the app version from `packageInfo.version` instead of falling back to `1.0.0` in the web build, and shows `1.7.2`.
- **Marketplace preview badges.** Preview kind badges use a dark backdrop with light text so they stay readable over preview images.
- **Audit and refactor carried in this release.** Library and store helpers were split into `collectionHelpers` and `importHelpers` with no behavior change; 17 before/after audit screenshots and the numbered 1.7.1 Windows checklist were added in PR #21. No new look or design changes beyond the merged audit fixes.

### Shipped

- **Version bump and tag:** `1.7.2` in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, committed as `1712f894622a0dfb3c8ad31e26532537530ceb31`; `v1.7.2` tagged at the same commit. Release run `51273609195` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`.
- **Assets:** `Fullscreen.Clock_1.7.2_x64-setup.exe` 2,817,578 bytes + `.sig` 448 bytes; `Fullscreen.Clock_1.7.2_x64_en-US.msi` 3,674,112 bytes + `.sig` 448 bytes; `latest.json` 751 bytes version `1.7.2`. Installer, MSI, both `.sig` files, `latest.json` and the release page all returned HTTP 200; `releases/latest` is `v1.7.2`, not a draft and not a pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commit `2ccb5c56410bc5faa882a5ac2de9979efee620f2` “Landing site: New in 1.7.2” authored `Teck`; live page checked at 1600×900 and 1280×800 shows version `1.7.2`, has no `1.7.1` text, and has no horizontal overflow. Temporary helper workflows removed from `main`.

### Notes

- Version 1.7.2 in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. Suite: 47 files, 471 tests. `npx tsc --noEmit`, `npm run build`, marketplace validator (53 submissions valid), validator self-test and repository host-name scan pass. No unmerged look or token changes.
- **Unsigned installer unchanged.** No code-signing changes. Windows SmartScreen still warns on first run.
- **Left for a real Windows PC:** checking the light theme, keyboard focus rings and the About version in the installed 1.7.2 app, and the in-app updater flow to 1.7.2 from an older release.

## 1.7.1 — 2026-12-23

### Fixed

- **Saved clock windows stay on the right monitor when Windows reorders displays.** Saved-window lookup and restore now resolve the live monitor id and display key, and saved keys are migrated when the monitor list refreshes or the app resumes. Library saves and display pickers use the same resolved target.
- **Imported designs keep local videos used only in a saved variant.** Video cleanup now collects asset ids from the whole design, including variants, through a shared helper used by the Inspector and cleanup path.
- **A video removed during an import is not deleted while the import runs.** Per-asset pending guards and per-import active markers are written before the desktop save and re-checked right before deletion; cleanup skips any guarded asset.
- **A failed video no longer retries in a loop.** The unreadable error is cleared only when the video source changes, not when the kind becomes unreadable, so the message stays visible.
- **Review fixes.** `sanitizeBackground` trims video URLs after the safe-URL check; saved-window display values, restore targets and key migration share helpers so Library, Settings and App agree. Tests cover the guards, race cleanup, variant asset collection, saved-window reorder migration and the visible error state.

### Shipped

- **PR #20 merged** to `main` at `5aa40b700c4badc7c8bc07188fa21855e884701c`; `v1.7.1` tagged at `5d46b9dca7f2c664f8914041730a1005b0e517f8` (includes the Windows CRLF test-read fix). Release run `51264615198` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`.
- **Assets:** `Fullscreen.Clock_1.7.1_x64-setup.exe` 2,817,371 bytes + `.sig` 448 bytes; `Fullscreen.Clock_1.7.1_x64_en-US.msi` 3,674,112 bytes + `.sig` 448 bytes; `latest.json` 751 bytes version 1.7.1. Installer range request HTTP 206, installer/MSI/sig full requests HTTP 200, release page HTTP 200; `releases/latest` is `v1.7.1`, not draft or pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commit `a4e46734` “Landing site: New in 1.7.1” authored `github-actions[bot]`; live page shows New in 1.7.1 ×2, Version 1.7.1 ×1 and 1.7.1 ×6, with no 1.7.0 text. Temporary helper workflow removed from `main`.
- **Review:** Sourcery posted 11 inline findings on PR #20. 10 were valid and fixed in commit `c00d6869adefff5cf7635303698ab112a07f40df`; #4 (monitor hardware identity) was skipped because the Tauri monitor API exposes no hardware display id, so keys stay name + resolution, shared with assignments and Rust. Sourcery acknowledged with no new findings. CodeRabbit posted 3 minor comments, two overlapping fixed #5/#6.

### Notes

- Version 1.7.1 in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. New and updated tests: `tests/pr1617-catchup.test.ts` (12), `tests/pr1617-import-guard.test.ts` (3), `tests/rel150-polish.test.ts` (9) and `tests/rel150-portable.test.ts` (20); suite: 47 files, 471 tests. `npx tsc --noEmit`, `npm run build`, marketplace validator (53 submissions valid), validator self-test and repository host-name scan pass. No look or design-token changes.
- **Unsigned installer unchanged.** No code-signing changes. Windows SmartScreen still warns on first run.
- **Left for a real Windows PC:** installing 1.7.1 over 1.7.0 and checking saved clock windows after Windows reorders displays, importing a design with a variant-only local video, removing a video mid-import, and watching a failed video stay on its error without retrying. The in-app updater flow itself is also still untested on a real Windows 10 or 11 PC.

## 1.7.0 — 2026-12-23

### Added

- **Collections finished: drag-and-drop and bulk select.** Drag a collection handle to reorder collections; drag a design card onto another card to reorder it inside its collection, or onto a collection section to add it or move it there. Every move also has keyboard and screen-reader paths: Move collection up/down, Move design up/down, Add to collection (with Move here), and a polite live region that announces each move. Each card has a selection checkbox; the bulk bar can select all shown designs and add them to a collection, move them into a collection (removing them from others), or export just the selected designs. The bulk dialog can also create a new collection and apply the selection in one step.
- **Upgrade lock-in.** `docs/UPDATES.md` and `docs/WINDOWS.md` (checklist item 34) now describe checking an install over 1.5.0 and 1.6.0. `tests/rel170-upgrade.test.ts` boots saved 1.5.0-shaped and 1.6.0-shaped state and proves that library designs, collection order and members, saved clock windows, per-display assignments and day/night schedules survive. The release body now carries a short “Upgrading from an older version (1.5.0 or 1.6.0)” note alongside the existing unsigned-installer SmartScreen note.
- **Atomic desktop day/night switching.** The shell now has `apply_clock_updates`, which sends one in-place `clock-update` event to every open clock window and records the current design/theme per window; it never shows, reopens, moves or focuses a window. The main window debounces schedule passes by 120 ms, the minute timer aligns to whole-minute boundaries with `msUntilMinuteBoundary`, and a window opened during a pass is caught by a follow-up plan. Each window updates its design and saved tone without a flash of the old design or a focus jump.

### Fixed

- **Backup bundles restore their settings.** Export backup already wrote settings, but import only restored designs, collections and alarms. Bundle import now validates and restores settings in the same all-or-nothing transaction, remapping `defaultDesignId`, display assignments, day/night design slots and saved clock windows to the final imported/replaced ids and dropping references to skipped designs.
- **Malformed saved collections no longer crash the Library.** Collections loaded from disk are sanitized: missing or non-string names become a unique `Collection` name, duplicate collection ids are dropped, duplicate member ids are removed, and references to missing designs are filtered. A null collection name previously threw when creating a new collection.
- **Same-name designs inside one import file no longer overwrite each other.** Only the first copy in a file can Replace an existing design; later copies of the same name are Keep both (renamed) or Skip, and the store also refuses to replace the same target twice in one batch.
- **Mixed-choice bundle imports no longer create empty collections for skipped designs.** A bundle keeps a collection that was empty in the backup, but not one whose members were all skipped.
- **Fallback screensaver follows the primary display assignment.** When no day/night schedule is active, the in-window/fallback screensaver now uses the primary display's assigned design instead of always showing the default design, matching the desktop screensaver windows.
- **Bot review fixes.** Clock-window updates now emit only to the target window and carry the current design snapshot, so a window with an older store shows the new revision; a window whose listener mounted after an emit reads the pending update from the shell, and windows opened during a pass trigger a follow-up pass. Schedule passes queue instead of dropping changes while busy, retry a partial batch, and the main window listens for every opened clock window. Bulk create-and-add reads the fresh collection, stale deleted designs are filtered out of bulk actions, dropping a card onto another card inserts before the target consistently, dragging between collections removes the design from every other collection, skipped bundle designs cannot resolve settings references through a same-id library design, and a failed save rolls back the import without discarding edits made while the save was pending. Import Replace also refuses to overwrite a design whose revision changed after planning.

### Shipped

- **PR #19 merged** to `main` at `df3311ca0b4970a0c794c0ccf3ad90de07053d1f`; `v1.7.0` tagged at `759cc3bbdeec8c5bac199061d189d03cf3b2cea9` (Release body note commit). Release run `51245088910` on `windows-latest` succeeded through `Run Rust tests`, `Run frontend tests`, `Build app and installers` and `Publish release`.
- **Assets:** `Fullscreen.Clock_1.7.0_x64-setup.exe` 2,817,153 bytes + `.sig` 448 bytes; `Fullscreen.Clock_1.7.0_x64_en-US.msi` 3,674,112 bytes + `.sig` 448 bytes; `latest.json` 751 bytes version 1.7.0. Installer range request HTTP 206, installer/MSI/sig full requests HTTP 200, release page HTTP 200; `releases/latest` is `v1.7.0`, not draft or pre-release. Unsigned; SmartScreen note unchanged.
- **Landing:** `gh-pages` commit `153dfa86` “Landing site: New in 1.7.0” authored `github-actions[bot]`; live page shows New in 1.7.0 ×2 and Version 1.7.0 ×3, with no 1.6.0 text. Temporary helper workflow removed from `main`.
- **Review:** Sourcery posted 14 inline findings on PR #19; all 14 were real and fixed in commit `cb14b334` before merge (targeted window emit, shell catch-up read, full design snapshot, queued schedule passes, partial retry, opened-window event, fresh-collection bulk create, stale deleted selection filtering, consistent drop insert index, cross-collection move semantics, skipped-design settings guard, concurrent-edit rollback, replace revision guard, skipped-settings regression test). CodeRabbit posted no findings (review stayed in progress).

### Notes

- Version 1.7.0 in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. New tests: `tests/rel170-upgrade.test.ts` (2), `tests/rel170-collections.test.ts` (3), `tests/rel170-daynight.test.ts` (5) and `tests/rel170-import-defects.test.ts` (8). Suite: 45 files, 456 tests; `npx tsc --noEmit`, `npm run build`, marketplace validator (53 submissions valid), validator self-test and repository host-name scan pass. Browser review at 1600×900 and 1366×700 in dark and light: Library bulk selection, Move to collection dialog, collection reorder by button and drag, design move buttons, zero horizontal overflow. Screenshots: `docs/screenshots/rel170-*.png`. Rust tests and the Windows build run in Release CI only.
- **Unsigned installer unchanged.** No code-signing changes. Windows SmartScreen still warns on first run.
- **Left for a real Windows PC:** installing 1.7.0 over real 1.5.0/1.6.0 data, in-place multi-window switching with real WebView2 clock windows (no flash, no focus jump, tone/always-on-top kept), a window opened right at the switch on a second display, and the real Windows screensaver. See `docs/WINDOWS.md` checklist items 34–37.

## 1.6.0 — 2026-12-23

### Added

- **Collections.** Design Library now groups designs into named collections with your chosen order: collection chips and ordered sections, move collections up/down, reorder designs inside a collection, move a design between collections, rename and delete collections, and an **Other designs** section for ungrouped designs. Collections travel on the existing portable format (`collections` on single-design, design-set and bundle files). Design-set and single-design exports include only collections that contain an exported design, filtered to those designs; backups keep every collection name and order. Import merges same-name collections while keeping existing members and appending mapped imported members, and older files without `collections` still import cleanly. Deleting a design removes it from every collection.
- **Import conflict controls.** Library **Import** and Settings → Storage import now open an **Import designs** preview with counts for **new**, **replace**, **keep both** and **skip**, and a per-design choice for every same-name conflict. Replace updates the existing custom design in place (same id, name, origin, createdAt, so collections, display assignments, day/night schedules and saved windows keep working); Keep both adds a renamed copy; Skip leaves the library unchanged. Built-in presets can only be kept or skipped. Skipped videos are never stored, all-or-nothing rollback still restores designs, collections, alarms and stored video files, and skipping every design (including a bundle) is a clean no-op.
- **Automatic day/night design.** Settings → Display adds a **Day and night design** card per display with an enable switch, day and night design pickers, day and night start times (local device clock) and a current-period badge. An enabled schedule takes over that display in Present, Test, Open clock, restored saved windows and the fullscreen screensaver, and updates every open clock window at the switch by opening the scheduled replacement before closing the old one, preserving display, tone and always-on-top. Schedules are stored in `settings.monitors.dayNight` (keyed `primary` for one display, stable display key for multiple), sanitize on load, are remapped when duplicate designs merge, are cleaned when designs are deleted, survive restart, handle a display with only one design set, keep the day design when both switch times are equal, and evaluate at whole-minute granularity so they never flip back and forth around the switch time.
- **Rust clock-window metadata.** `ClockWindowInfo` now reports `always_on_top` parsed from the window URL (`top=1`), and new clock windows carry `&top=1` when always-on-top is on, so a scheduled window replacement can preserve that setting. Rust builds and tests run in Release CI only (no local Rust toolchain).

### Fixed

- **Skipping every design in a bundle is now a true no-op.** Previously all designs skipped still created empty bundle collections and added bundle alarms, despite the dialog saying nothing would change. The import now returns before touching collections, alarms or videos when every design is skipped.
- **A replace whose target vanished no longer adds a surprise design.** If the existing design to replace is deleted while videos are being stored, the store skips that replacement instead of adding it as a new design outside the custom-design capacity count.
- **A single-display schedule survives a second display.** A schedule saved under `primary` still applies to the primary display after a second monitor appears, until that display gets its own schedule.
- **Collection and saved-window UI edge cases.** Creating a collection from an existing collection name in the design's Collections dialog now adds the design instead of toggling it out, the New collection dialog rejects duplicate names, and saving a clock window remembers the chosen design rather than whichever day/night period happened to be showing.

### Notes

- Version 1.6.0 in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. New tests: `tests/rel160-collections.test.ts` (9), `tests/rel160-import-conflicts.test.ts` (10) and `tests/rel160-daynight.test.ts` (14). Suite: 41 files, 438 tests; `npx tsc --noEmit`, `npm run build`, marketplace validator (53 submissions valid), validator self-test and repository host-name scan pass. Browser review: Library collection sections, import preview dialog and Settings day/night card at 1600×900 and 1366×700 in dark and light with zero horizontal overflow. Rust tests and the Windows build run in Release CI only.
- **Shipped from PR #18.** Merged to `main` at `a7ff388debc403a3964287592e9cd09fc291c646`; tag `v1.6.0` at the same commit. Release run `51238143696` on `windows-latest` succeeded (`Run Rust tests`, `Run frontend tests`, `Build app and installers`, `Publish release`). Assets: `Fullscreen.Clock_1.6.0_x64-setup.exe` (2,805,927 bytes), its `.sig` (448 bytes), `Fullscreen.Clock_1.6.0_x64_en-US.msi` (3,657,728 bytes), its `.sig` (448 bytes), `latest.json` (751 bytes, version 1.6.0). `releases/latest` reports `v1.6.0`, not draft and not pre-release; installer range request HTTP 206, MSI HTTP 200, release page HTTP 200. Landing `gh-pages` `136ff1859d1e3c994859a9b13b084e0d69743524` “Landing site: New in 1.6.0” (authored `github-actions[bot]`) shows New in 1.6.0 and Version 1.6.0.
- **Bot review on PR #18.** Sourcery declined to review because the PR changed 2,711 lines, over its 2,500-line OSS limit. CodeRabbit was rate limited at PR creation; a manual review request was accepted and showed “review in progress”, but no review findings or inline comments were posted before merge. No bot findings were left unaddressed; four real defects found during our own review pass are listed under Fixed above.
- **Left for a real Windows PC:** native file dialogs for export/import, desktop video asset storage and playback, real multi-monitor layout and window placement, scheduled replacement of actual open clock windows (including always-on-top preservation and a failure keeping the old window), installation/update migration of a real 1.5.0 install, and screensaver launch on real displays. See `docs/WINDOWS.md` checklist items 29–33.

## 1.5.0 — 2026-12-23

### Fixed

- **12-hour setting now applies to every clock, design, preview and window.** Older custom and imported designs could store an explicit `hourCycle: "24h"` (or word-clock `mode: "24h"`) and silently override Settings → Time → Hour cycle, so switching to 12-hour left them on 24-hour. A one-time 1.5.0 migration (`hour-cycle-inherit-all-designs`) switches every non-built-in design, including saved variants, to follow the app setting; installed marketplace designs keep the earlier 1.3.9 migration rules, and a format chosen after the migration is kept. The setting reaches Digital, Flip, Binary, Word, World, Ambient and Analog clocks, Library/Studio/marketplace previews, monitor windows and the screensaver. A design that deliberately keeps its own format is marked `Own 12-hour/24-hour format` on its Library card, listed in Settings → Time, and shown in a Studio banner and Inspector notice with a **Use app setting** button.
- **Settings → Display single-display card review.** On one display the Saved clock windows row showed both **Primary display** and **This display** for the same screen. It now shows the display once as a disabled **This display** picker (or the real display name), and the card text says “Design, clock tone and always-on-top.” The Open clock windows card keeps its empty state on one display.
- **Quiet polish.** Backup list failures now show “Could not read your backups: …” instead of pretending there are no backups, and backup/restore/delete failures show plain error toasts. The Open clock windows card shows “Open clock windows could not be checked. Try again.” with a Refresh button when the check fails. Library empty states say “No designs match” for a search/filter miss and “No designs yet” only for a truly empty library. Library cards are labelled groups with real buttons, so keyboard and screen-reader users no longer tab through a fake button that wraps other buttons.

### Added

- **Portable design export and import.** Library **Export set…** opens a picker (tick individual designs, **Select all**, **Only my designs**, **Clear**) and writes one portable JSON file (`kind: "designs"`, up to 200 designs). Per-card **Export JSON**, **Export backup** and Settings → Storage **Export** use the same pipeline. Referenced local video files are embedded as base64 (up to 48 MB per video, 72 MB per file) and stored under fresh local ids on import, with every `asset://` reference (base and variants) remapped. Settings → Storage restore and Library **Import** use the same all-or-nothing validation: envelope/app/kind/schema checks, each design and element, embedded raster images and SVG safety, missing video references, base64, magic bytes, extension, asset kind and size. A broken, plugin, future-schema or unsupported file gives one plain error (“Import failed · …”) and changes nothing; if storing a later video fails, earlier stored videos are rolled back. The honest library limit is 200 custom/imported designs; imports, Library backups and marketplace installs that would pass it are refused with a plain message, and the Export designs dialog states the current count.
- **Desktop export limit aligned.** `write_export` in the Rust shell now accepts up to 72 MB so a portable file with one 48 MB video can be written by the Windows app. This Rust change is compiled and tested only in Release CI (there is no local Rust toolchain).

### Notes

- Version 1.5.0 in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. New tests: `tests/rel150-hour-cycle.test.tsx` (7), `tests/rel150-portable.test.ts` (20) and `tests/rel150-polish.test.ts` (9); `tests/schema.test.ts`, `tests/backups.test.ts`, `tests/history.test.ts` and `tests/storage.test.ts` were updated for strict all-or-nothing import, the new migration marker and the library limit. Suite: 38 files, 405 tests; network-free `npx tsc --noEmit`, `npm run build`, marketplace validator (53 submissions valid) and validator self-test all pass; repository host-name scan is clean. Rust tests and the Windows build run in Release CI only.
- **Shipped from PR #17.** Merged to `main` at `7c7b84521b9f167306d9348b330c412d398546b1`; tag `v1.5.0` at the same commit. Release run `51229886120` on `windows-latest` succeeded (`Run Rust tests`, `Run frontend tests`, `Build app and installers`, `Publish release`). Assets: `Fullscreen.Clock_1.5.0_x64-setup.exe` (2,799,633 bytes), its `.sig` (448 bytes), `Fullscreen.Clock_1.5.0_x64_en-US.msi` (3,653,632 bytes), its `.sig` (448 bytes), `latest.json` (751 bytes, version 1.5.0). `releases/latest` reports `v1.5.0`, not draft and not pre-release; installer range request HTTP 206, MSI HTTP 200, release page HTTP 200. Landing `gh-pages` `d9b416b` “Landing site: New in 1.5.0” (authored `github-actions[bot]`) shows New in 1.5.0 and Version 1.5.0.
- **Review fixes on PR #17.** All 33 findings from Sourcery (20) and CodeRabbit (13) were read and fixed before merge: portable files now reject remote image/video URLs, inline videos the schema would truncate, mismatched MIME types, invalid bundle alarm labels and over-limit exports; export byte counts use UTF-8 and report real video bytes; long video names keep their extension; exports over 40 videos or 200 designs fail before reading files; imports mark videos in flight so cleanup cannot delete them, include saved-variant videos in cleanup, recheck capacity after async work, map restored collections to their saved members and roll back designs plus persisted state when saving fails; pre-1.5 exports without `formatPolicy: "preserve"` inherit Settings, while 1.5 exports keep deliberate own formats; fresh installs record both migration markers; creating, duplicating and saving as new enforce the 200-design limit; backup list/delete/window lookup failures reach Settings, manual backup/restore shows one toast, and failed restores keep the current designs; the single-display picker normalizes legacy display keys. Tests were strengthened for persisted migration markers, analog AM/PM isolation and real button semantics.
- Browser checks on a local dev server (Chromium): reproduced the 12-hour override with a seeded old custom design (global 12-hour, preview still 21:07), confirmed the migration and own-format badge/Studio banner/Settings note and the **Use app setting** action; exported a seeded local-MP4 design through **Export set…** (17,241-byte file, base64 MP4 inside), cleared localStorage and IndexedDB, imported it back (fresh `asset://` id, 24-byte MP4 stored under the new id) and imported a broken file (plain error, 13-card library and stored asset unchanged); viewed the single-display Saved/Open clock windows cards at 1600×900, 1366×700 and 390×844 in dark and light with no horizontal overflow. The remapped MP4 was not played back in a real `<video>` element, and real desktop asset/export commands, file dialogs and installed-app behaviour were not checked on a Windows PC.

## 1.4.0 — 2026-12-23

### Added

- **Video backgrounds from a local file.** In Design Studio → Background → Video, the new Source switch offers **Video file** beside **Video URL**. Choose an MP4, WebM or MOV file (up to 48 MB). In the Windows app the video is written to the app data `assets/` folder and only a metadata row goes in SQLite; in the browser it is stored in IndexedDB. The design JSON holds only a short `asset://<id>` reference and a small first-frame JPEG poster, never the video data. Studio shows the poster while the video loads and offers a **Still frame when motion is reduced** toggle that shows the poster when Reduce motion is on. A missing or unreadable file falls back to the design’s background colour and shows a clear error in Studio and on the canvas/clock. Saved designs keep working after restarts and reloads. Desktop asset protocol scope is limited to `$APPDATA/assets/**`.
- **Idle and screensaver mode.** Screensaver now has a **Fullscreen clock** mode (the default for new installs) beside **Moving clock** and **Blank screen**. After the idle time, from Settings → Screensaver → **Start screensaver**, or with the new global `Ctrl+Alt+L` shortcut, the design fills the screen with the mouse cursor hidden. Any key, mouse movement, click, touch or wheel scroll always exits, so the old `exitOnInput: false` lock is ignored. Pressing the hotkey while it is showing turns it off. On Windows the fullscreen saver opens a clock window on every real display using per-monitor assignments; in the browser it overlays the current window.
- **Per-monitor design assignment.** Displays are detected at runtime and refreshed on focus, resize, visibility change, sleep/resume and a 15-second timer. With one screen, the Library has no per-card display picker or “Display…” button, and Settings keeps only the single Default design picker (no Monitors card or Displays manager). With two or more screens the per-monitor manager appears, with design, tone, always-on-top and clock-window controls. Browser preview of the multi-display UI: open the app with `?previewDisplays=2` (up to 4).
- **Narrow Studio panel toggle fixed.** “Show or hide panels” now hides the left shelf at 860 px and narrower (the wrapper’s inline `display: contents` had beaten the collapsed rule), so the Inspector and its video controls are reachable at 390×844.

### Notes

- Shipped from PR #16 (review triage in `engineering/quality-report.md`). New tests: `tests/video-background.test.ts`, `tests/rel140-screensaver.test.ts`, `tests/rel140-monitors.test.ts`, plus Rust tests in `src-tauri/src/commands/filesystem.rs`. Suite: 35 files, 368 tests; Rust tests: 10. Release run `51219734798` succeeded; assets: `Fullscreen.Clock_1.4.0_x64-setup.exe` (2,792,919 bytes), `Fullscreen.Clock_1.4.0_x64_en-US.msi` (3,645,440 bytes), `latest.json` (751 bytes).
- Review follow-ups fixed before merge: unique asset ids and orphan-file cleanup on failed saves; import completion tied to the originating design and request; missing or unreadable source handling kept separate from an empty source; poster shown during hydration and after reduced-motion remount; hydration retries after a temporary lookup failure; URL video errors re-render; IndexedDB writes wait for transaction completion; unused local videos are removed after checking designs, draft and history; filename sanitizer keeps the extension; `protocol-asset` Cargo feature added; screensaver input closes every saver window on all displays and cancels a pending launch; clock-window activity resets the idle timer and clock windows do not run competing fullscreen savers; a partial saver launch falls back to the in-window overlay; a failed window lookup no longer drops tracked saver windows; saved assignments use stable monitor identity, survive temporary absence and follow reordering; Library and Settings consume the live display list; saved clock-window management stays available on a single display; `Mod` accelerators are converted before native registration, accelerators are validated before unregistering, saved shortcuts are registered after settings load, and old saved shortcut lists gain the new screensaver default; long filenames keep their extension; loop start is clamped to the clip length; README screensaver text, tests and Windows checklist updated.

## 1.3.9 — 2026-12-22

### Fixed

- **Older Sourcery review findings triaged (PRs #2, #4, #5, #6, #10 and #11).** 23 inline comments were judged against main: **16 valid and fixed, 7 skipped** (already fixed on main or no longer real). Full table in `engineering/quality-report.md` (Cycle 1.3.9).
  - **Settings navigation (#2).** `goToSettings(section)` and direct `settings:<section>` events reach the requested section even when Settings is already open. The section is remembered only when navigation is accepted, so cancelling a dirty-draft prompt never leaves a stale section for the next visit. Bare `settings` opens General or consumes the pending handoff.
  - **Hour cycle on existing installs (#4).** A one-time migration (`hour-cycle-inherit-installs`) switches clocks in installed marketplace designs from a fixed `12h`/`24h` to `inherit`, in the base elements and saved variants, without touching other edits. Explicit choices made after the migration stay untouched. The marketplace starter template now uses `inherit` in both sample clocks.
  - **Persistence edge cases (#5).** `load_state` returns a snapshot when only `state_extra` rows exist. Saves carry an optimistic revision lock stored in a reserved key; a stale snapshot (including one from an older build with no revision field) cannot overwrite newer installs. Saves from the same window are serialized. On a cross-window conflict the newer state is three-way merged with local edits and saved again. Recovered backups force-save over a newer revision, and a rejected backup restore reports failure instead of success.
  - **Edit in Studio and clock windows (#6).** A dirty same-design draft is kept; a different dirty draft asks before replacing. Clock-window requests are numbered, stored until the main window consumes them, and the live listener is registered before the startup take, with focus/visibility and periodic retries. Only the labelled clock window closes, and only after the request is accepted. The confirmation dialog sits above a retained clock, and cancelling leaves the clock open.
  - **Palette tests (#10/#11).** The palette signature compares only colours visible in the selected background, enabled overlays and visible elements; it parses hex, rgb/rgba, hsl/hsla and eight-digit hex; fully transparent colours and dormant background fields are ignored. Visible empty image/video fallbacks count.

### Notes

- Shipped from merged PR #15. Sourcery reviewed that PR too: 12 inline comments, all valid and fixed in follow-up commits (startup listener order, cancellation safety, stale section handoff, modal above clock, variants migration, serialized saves, backup restore failure, transparent/empty backdrop palette cases). CodeRabbit posted 9 inline comments on the first commit; all were fixed (2 were already fixed before those comments posted), and CodeRabbit then skipped re-review of later commits because the repository has fewer than 10 stars. Suite: 32 files, 335 tests; Rust tests: 7.

## 1.3.8 — 2026-12-22

### Added

- **Utilities page redesigned.** Utilities has a clear one-line purpose and two groups: **Timers** (Stopwatch, Countdown, Pomodoro) and **Schedule & conditions** (Alarms, Weather). Each tool is a card with an icon tile, short description, status badge, display panel and actions. Alarms have a tidy empty state and a “New alarm” form panel. Cards lift slightly on hover with an accent edge highlight and show a focus ring for keyboard users. The layout is three columns on wide screens, two on medium screens and one on narrow screens, in dark and light themes. Every existing tool and action is unchanged, including Weather refresh and the Weather settings button that opens Settings → Weather. Before/after screenshots: `docs/screenshots/rel138-utilities-*.jpg` at 1600×900, 1366×700 and 390×844.

### Fixed

- **Sourcery review findings from PRs #7, #9, #13 and #14 (29 inline comments triaged).** 28 were valid and are fixed; one was already fixed on current main (uninstall already filters `origin === 'imported'`, so user designs were not deleted). No finding was rejected. Full table in `engineering/quality-report.md`.
  - **Marketplace installs and duplicate cleanup (#7).** Uninstalling an item keeps a design that another install record still points at, and replacing an older install does the same. Duplicate cleanup never merges a user design or built-in with an identical imported copy. Reference remapping now also rewrites history snapshots and saved clock-window design ids, and the store uses the remapped history. Reinstall adoption only adopts another imported marketplace copy, searches designs staged earlier in the same package, and keeps names unique when it restores an item name; built-ins are never renamed.
  - **Sidebar and narrow windows (#9).** Expanding the menu at 1080px or narrower now shows the full sidebar; narrow windows start as the icon rail until the user presses Expand. The expanded sidebar is 14.25rem wide and the brand text truncates before the collapse button, so the header no longer overlaps. Nav buttons have accessible names in collapsed mode (`aria-label`). Other tabs follow the saved sidebar preference through the `storage` event. The collapsed storage chip keeps its status dot. Smooth page scrolling turns off for the OS reduced-motion preference and for the in-app Reduce motion setting.
  - **Marketplace previews (#13).** Preview packages are validated and sanitized before rendering; invalid designs are skipped (or show “Preview unavailable”), and remote image/video background URLs are stripped so viewing a card never contacts a publisher host. A generation counter drops in-flight responses after `clearPreviews()`. The preview observer stays active and pauses cards that scroll away. Visible cards re-request previews after a sync clears the cache. Failed previews are retried after 5 seconds. Any successful catalog sync, including background refresh, clears the preview cache.
  - **Accent color and animations (#14).** Accent changes now recolour saved variants too (their elements and accent). HSL/HSLA colours and low-saturation or near-white chromatic colours are shifted, and only colour-valued properties are rewritten, so authored text and names stay unchanged. The Loop forever toggle now works for Rotate, Pulse, Float and Breathe (they still default to Loop forever); choosing an entrance animation turns Loop forever off. Animated CSS backgrounds and the audio visualizer draw loop pause while a stage is not playing. The in-app reduced-motion setting no longer disables element animation loops. The loop regression test now checks the data-loop rule and that no rule forces infinite against it.

### Notes

- Shipped from merged PR #7 (`9a3c84a`), PR #9, PR #13 (`21171fb`) and PR #14 (`dedb46a`) review comments handled before this release. New regression tests cover the store/dedupe remap, shared uninstall, adoption, preview sanitizing, stale responses, retry timers, accent variants/HSL/low-saturation/text, loop CSS and paused stages. Suite: 31 files, 313 tests.
- CodeRabbit summaries on the four PRs carried no defects: PR #7 and #9 reported “Review failed” because the PR was closed, PR #13 was “review in progress”, and PR #14 had no summary comment.

## 1.3.7 — 2026-12-22

### Added

- **Marketplace cards show the clock before you install it.** Design cards now carry a live preview of the design, drawn like a Library card. The package is downloaded only when its card scrolls into view, four downloads at a time, and kept in a session cache. Plugin cards show a preview of the included design plus what is inside (for example "1 design · 1 component"); shader-only plugins list their contents by name (for example "2 shaders"). The Marketplace search box and source filter now use the app input style, and syncing the catalog clears the preview cache. Cards have no inner padding and a 16:9 preview area.

### Fixed

- **Library scrolling is smooth and previews pause.** A Library card preview pauses while its card is offscreen and while the page scrolls, so the grid does less work during a scroll. Hover lift is off during scrolling, and the page uses smooth scrolling.
- **Imported design cards fit inside the grid.** The card footer now wraps, so all action icons and the display picker stay inside the card with no horizontal overflow, including imported designs that have five action icons.
- **Accent color recolours the design.** Changing Accent color in Design Studio now rotates every chromatic element colour (text, glow, outlines, highlights, shape fills, widget tints and gradients) by the hue change. The canvas background and neutral whites, blacks and greys stay the same. The code is in `src/editor/accent.ts`, wired to the Accent color field in `src/editor/Inspector.tsx`.
- **Pulse, Float, Breathe and Rotate loop forever.** These four element animations now keep moving after their first pass instead of stopping. Choosing one in the Inspector turns Loop forever on. The reduced-motion block now only shortens UI toasts and no longer disables clock element animations.

### Notes

- Shipped from merged PR #13 (`21171fb`) and PR #14 (`dedb46a`). New tests in `tests/accent-color.test.ts` cover the accent colour change and the looping animations; the suite has 31 files and 304 tests.

## 1.3.6 — 2026-12-22

### Fixed

- **The colour picker stays on screen.** The colour popover in Design Studio (Background colour, element colours, gradient stops and other colour fields) was drawn inside the scrollable Inspector panel, so near the right edge or bottom of the window it could be cut off. It is now drawn at the page level with fixed position: its left edge is kept inside the viewport, it opens above the button when there is no room below, and it gets its own scroll bar when the window is short. It closes on a click outside or on Escape.
- **Marketplace theme palettes look different.** The 28 themed designs in seven families (analog-classic, flip-studio, futuristic, luxury, midnight, minimal, terminal) had four palettes that differed only in faint tints. Each palette now uses its own colour — fern green, lagoon cyan, indigo violet, rose pink — on the background tint, clock, accents, dividers and settings. Descriptions were updated and the catalog rebuilt. A palette test (from PR #11) now fails if two palettes in a family share the same colours.
- **The Marketplace separates designs, plugins and installed items with tabs.** The Marketplace now has three tabs with live counts: Designs, Plugins and Installed. Designs shows only designs, Plugins shows only plugins, and Installed shows only the installed list. Search and the source filter stay on the Designs and Plugins tabs and are hidden on Installed. Installing an item updates the Installed count.

### Notes

- Older saved state is kept. The release workflow now runs the frontend tests (`npm test`, vitest) before the build, next to the Rust tests, so the merged-code guard test runs on every release.

## 1.3.5 — 2026-12-22

### Fixed

- **Duplicate designs in the library are merged into one.** Older versions could add the same marketplace item again on a restart and save the extra copy as "Name 2". On load, the app now groups library designs that have the same base name (the name without a trailing number) and identical content. Each group is merged into one design. The kept copy is the one the marketplace install record points at, then a copy without a number suffix, then the oldest copy. Favorites, collections, the default design, monitor assignments and marketplace install records are moved to the kept copy. Designs with the same base name but different content are left alone.
- **Reinstalling an item reuses the copy you already have.** If the library already holds a design with the same base name and identical content, installing that marketplace item adopts that copy instead of adding "Name 2", and restores the item's name. The install record then points at the existing copy.

### Notes

- Older saved state is cleaned on load. No action is needed after updating. A guard test in `tests/merged-code-guard.test.ts` now fails the test suite if the duplicate-cleanup code (`src/services/dedupe.ts`), its store wiring, the `state_extra` schema from 1.3.4 or the Rust tests are missing from the tree.

## 1.3.4 — 2026-12-22

### Fixed

- **Marketplace installs and your own parts now survive restarts and updates.** The desktop save code stored only designs, settings, alarms, collections and favorites, so marketplace install records and sources, plugin shaders, reusable components, version history and the backup timestamp were lost after a restart or an app update. The SQLite database now has a `state_extra` table (schema version 2) that keeps every other part of the saved state as one JSON value per top-level key. An existing 1.3.3 database is migrated on first open without losing its designs or settings. Rust unit tests cover the save/load round trip and the migration from the 1.3.3 schema, and the Release workflow now runs `cargo test` before the build.
- **Edit in Studio from a clock now opens that design.** Present → Edit in Studio did nothing useful in a Windows clock window. The clock window now calls a new `open_in_studio` command: it raises the main window and sends it an `open-design` event with the design id, and the main window opens that design in Design Studio. In the browser, leaving fullscreen from Edit in Studio no longer flips the view back to the Library or the previous screen.

### Notes

- Older designs and saved state are kept. See `docs/WINDOWS.md`, "Saved state and Edit in Studio", for what the database stores and what was checked in this release.

## 1.3.3 — 2026-12-22

### Fixed

- **12-hour mode is complete in every clock renderer.** Settings > Time > Hour cycle now reaches every view, and 12-hour mode always shows AM/PM while 24-hour mode never does:
  - **Flip Clock** now shows a small split-flap AM/PM card beside the digits in 12-hour mode. The 24-hour layout is unchanged.
  - **Digital Clock** always shows AM/PM in 12-hour mode; the old per-element toggle was removed.
  - **World Clock rows** show AM/PM in 12-hour mode and none in 24-hour mode. Their date line never holds a time.
  - **Binary Clock** follows the hour cycle (App / 24h / 12h): it encodes 1–12 and shows an AM/PM label in 12-hour mode, and 0–23 with no label in 24-hour mode.
  - **Word Clock** follows the app hour cycle (App / 12h / 24h). The phrase adds an AM/PM chip in 12-hour mode. English 24-hour words drop "o'clock": "It is fourteen oh five", "It is quarter to twenty one", "It is twenty one hundred". The English letter grid is a 12-hour layout and falls back to the phrase in 24-hour mode.
  - **Analog Clock** gets an AM/PM indicator setting with Auto / On / Off, default Auto. Auto shows the small label under the pivot in 12-hour mode only, so 24-hour mode keeps the same dial as before.
  - **Ambient widgets**: Sun arc sunrise and sunset times carry AM/PM in 12-hour mode and none in 24-hour mode.
  - Static "24H" labels in the Midnight and Terminal presets (and their 8 marketplace designs) became cycle-neutral text.

### Notes

- Older designs with an explicit per-element hour cycle keep it. Choose App in Studio > Inspector > Time > Hour cycle to follow Settings > Time > Hour cycle.

## 1.3.2 — 2026-12-22

### Fixed

- **Marketplace palette colours.** In five themed families (studio, oled, retro, ambient, minimalist-white) the four palettes fern, lagoon, indigo and rose produced the same colours. Each of the 20 submission JSONs now has visible, legible colours per palette. The Retro bottom line got dark ink for contrast over the orange glow, and the Ambient halo got a higher opacity. Description grammar in 12 submissions ("in a indigo" → "in an indigo") was corrected and the catalog was rebuilt.
- **Hour cycle follows the app setting.** Stock designs and marketplace designs now store `hourCycle: "inherit"`, so they follow Settings > Time > Hour cycle. Before, many designs kept a fixed 24-hour or 12-hour switch. Digital Clock, Flip Clock and World Clock elements can still override the setting per element in Studio → Inspector → Time → Hour cycle (App / 24h / 12h).

### Improved

- **Stacked elements on the Studio canvas.** When elements overlap, Alt+click cycles through every element under the pointer, topmost first with wrap. A second click on the same spot does the same. A press-and-drag moves the selected element and does not cycle. A plain click on a single element is unchanged. New helper `src/editor/stackPick.ts`, wired in `src/editor/Canvas.tsx`, with `tests/stack-pick.test.ts`.

### Notes

- Designs copied before 1.3.2 keep their stored hour-cycle switch. See `docs/WINDOWS.md`, section "Hour cycle and older designs", for how to set an element back to "App".

## 1.3.1 — 2026-12-22

### Fixed

- **Studio → Presets tab crash.** Opening the Presets tab threw React error #310 because `useApp()` ran inside the `BUILTIN_PRESETS.map` callback. The hook now runs once at the top of `LeftPanel`.
- **Utilities → Weather settings button.** The button dispatched a `fsc:navigate` event that nothing handled. A new `src/services/navigate.ts` (`goToSettings(section)`, `takeSettingsSection()`) passes the request; the app shell switches to Settings and Settings opens on the requested section (Weather).
- **Marketplace page could not scroll.** The page now uses the same `.page` scroll container as Library, Studio and Settings, so the catalog and the Installed list are reachable at every window size, including 1366×700 and narrow phone widths.
- **Marketplace downloads failed in the installed Windows app.** The webview Content Security Policy allowed only the weather API in `connect-src`, so it blocked the GitHub catalog host and every third-party catalog ("Could not reach the server" / source not synced). `connect-src` now also allows `https://raw.githubusercontent.com`, `https://api.github.com` and `https:` for user-added HTTPS sources. The rest of the policy stays tight (`script-src 'self'`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'self'`). See `docs/WINDOWS.md`, "Network access and CSP".

### Improved

- **Variant durations.** Each variant card in Studio → Canvas & background → Variants now has a "Show for" seconds field. The base design hold is configurable as "Base duration" and stored as optional `design.baseDurationSec` (3..86400 s, default 60 s). Before, variant duration had no control and the base hold was fixed at 60 s.
- **Custom shader validation on save.** Saving a design now runs custom GLSL through `sanitizeShaderGlsl`; invalid code is dropped instead of kept.
- **Marketplace anti-bloat rule.** The validator rejects duplicate display names (case and punctuation ignored) across packages, designs, shaders and components, and rejects design names that copy a built-in preset name. `npm test` runs the validator and its self-test.
- **Sources.** Only the public site <https://nom-nom-hub.github.io/fullscreen-clock/> is referenced in the repository and docs.

### Tests

- New `tests/regressions.test.ts` (Presets hook order, Weather settings navigation, Marketplace scroll container, Windows CSP) and `tests/house-rules.test.ts`.

## 1.3.0 — 2026-12-22

- Timeline animation editor with keyframes, scrubbing, preview playback and Clock Mode playback.
- WebGL shader backgrounds, validated custom GLSL editor, plugin shaders and element effects (chromatic, glitch, VHS, bloom, pixel).
- SVG element with sanitised markup.
- New element animations and transitions; design variants with rotation, per-variant transition and timing.
- Reusable components: create from a selection, insert from Elements, plugin components.
- Ambient widgets (moon phase, sun arc, month calendar) and audio-reactive visualizers (bars, wave, ring, pulse; demo signal or opt-in microphone).
- Decentralized marketplace: official catalog in `marketplace/`, JSON submissions, validation workflow, catalog sync, install/uninstall, third-party sources.

## 1.2.0 — 2026-12-22

- Automatic backups and recovery from the newest readable backup; manual "Back up now"; backup list in Settings → Storage.
- Independent clock windows per display, saved and restored at launch, with focus/close controls.
- Advanced monitor assignment (design, tone, always-on-top, reconcile after sleep or display change).
- Screensaver mode (drifting clock or black screen).
- Design version history in Studio → History.
- Performance overlay (FPS, frame time, memory, DOM nodes).
- Accessibility options (high contrast, larger text, underlined links, keyboard hints) and reduced-motion support.
- Sleep/resume handling with a wall-clock jump detector and desktop watchdog.

## 1.0.0 — 2026-12-22

First public release: Library, Design Studio, Clock Mode and Settings for Windows, 12 built-in presets, five clock types, versioned design schema, import/export and in-app updates. Earlier releases and assets: <https://github.com/Nom-nom-hub/fullscreen-clock/releases>.
