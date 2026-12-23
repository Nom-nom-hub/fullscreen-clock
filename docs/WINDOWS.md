# Fullscreen Clock on Windows

This folder holds the Tauri 2 desktop shell for Fullscreen Clock. The web app in `src/` is the same code that runs in the browser build. The shell adds SQLite storage, native clock windows, the tray icon, startup registration, global shortcuts, native notifications and the Windows installer.

> Status: the Rust shell was written on a Linux cloud machine that has no Rust toolchain. It has not been compiled or run. Everything below must be built and tested on a real Windows 10/11 machine.

## What the shell adds

| Area | Where | Notes |
| --- | --- | --- |
| SQLite storage | `src/db.rs`, `src/commands/db.rs` | `fullscreen-clock.db` in the app data folder (`%APPDATA%\com.fullscreenclock.app`). WAL mode, `PRAGMA user_version` migrations, one transaction for every state save. Built-in presets are never stored or overwritten. |
| Imported assets | `src/commands/filesystem.rs` | Images, video and fonts go to `<app data>\assets\`. Only metadata rows go in SQLite. Exports go to `Documents\FullscreenClock\Exports\`. Backups go to `Documents\FullscreenClock\Backups\`. |
| Multi-monitor clock windows | `src/commands/display.rs`, `src/commands/windows.rs` | `clock-<n>` windows are borderless, fullscreen, positioned on the chosen monitor in physical pixels, then made fullscreen. One clock can be closed without closing the app. The main window is never closed by clock commands. |
| Tray | `src/lib.rs` | Open Clock, Design Studio, Design Library, Settings, Quit. Left click shows the main window. Closing the main window hides it to the tray; Quit exits fully. |
| Startup | `src/commands/startup.rs` | `tauri-plugin-autostart` (per-user `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`). |
| Global shortcuts | `src/commands/shortcuts.rs` | Defaults: `Ctrl+Alt+F` opens a clock, `Ctrl+Alt+Space` shows/hides the hub, `Ctrl+Alt+L` starts/stops the screensaver. The handler emits a `shortcut` event to the main window. |
| Notifications | `src/commands/notifications.rs` | Native toasts through `tauri-plugin-notification`. |
| Installer | `tauri.conf.json` | NSIS (per-user install) and MSI (WiX, `en-US`). |

## Frontend ↔ backend commands

`load_state`, `save_state`, `list_designs`, `get_design`, `upsert_design`, `delete_design`, `set_favorite`, `list_assets`, `delete_asset`, `backup_database`, `restore_database`, `get_shortcut_overrides`, `list_monitors`, `open_clock` (args `designId`, `monitorId`, `displayKey`, `theme`, `alwaysOnTop`, `screensaver`), `close_clock`, `list_clock_windows`, `focus_clock`, `refresh_clock_windows`, `set_always_on_top`, `set_fullscreen`, `show_main`, `open_in_studio` (arg `designId`; raises the main window and emits `open-design` with the id), `set_startup`, `get_startup`, `register_global_shortcuts`, `unregister_global_shortcuts`, `notify`, `write_export`, `save_asset`, `get_info`, `create_backup`, `list_backups`, `read_backup`, `delete_backup`.

Events sent to the frontend: `shortcut` (`{ id: "open-clock" | "show-app" | "screensaver" }`), `navigate` (`"studio" | "library" | "settings"`), `open-design` (design id string; opens that design in Design Studio) and `system-resume` (no payload; sent after sleep/resume or a clock jump).

## Network access and CSP

The desktop shell enforces a Content Security Policy (`app.security.csp` in `src-tauri/tauri.conf.json`). The Windows webview applies it to every request the frontend makes, unlike a normal browser tab opened on the web build.

- `connect-src` allows `'self'`, the Tauri IPC bridge (`ipc: http://ipc.localhost`), `https://api.open-meteo.com` (live weather), `https://raw.githubusercontent.com` (the official marketplace catalog and packages), `https://api.github.com` (release metadata) and `https:` (any HTTPS marketplace catalog a user adds as a third-party source).
- Version 1.3.0 shipped with only `https://api.open-meteo.com` in `connect-src`. The webview blocked the marketplace catalog download, so Sync and Install failed with "Could not reach the server" in the installed app while the same URL answered 200 in a browser. Version 1.3.1 adds the GitHub hosts and `https:` for this reason.
- Everything else stays tight: `default-src 'self'`, `script-src 'self'`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'self'`. Only `style-src` keeps `'unsafe-inline'` (React inline styles) and `img-src`/`media-src` allow external HTTPS images and video.
- Test on Windows: open Marketplace, press Sync catalog, install one item, then add a third-party HTTPS catalog and sync it. This cannot be checked from a browser tab.

## Multiple clock windows and saved layouts

- Each `open_clock` call creates a new independent window `clock-1`, `clock-2`, and so on. A window keeps its own design, display and tone. The URL carries `?env=clock&design=<id>&monitor=<index>&theme=<light|dark>`.
- `list_clock_windows` returns every open clock window with its label, design id, monitor index and tone, read from the window URL. `focus_clock` brings one window to the front. `close_clock` closes one window (with a label) or all of them.
- `open_clock` with `theme` adds a fixed clock tone for that window. `alwaysOnTop: true` sets the window above other windows.
- `refresh_clock_windows` re-places every clock window on its display and re-applies fullscreen. It runs after sleep/resume.
- Saved layouts (which design, display, tone and always-on-top flag to reopen on launch) live in app settings on the frontend and are opened with `open_clock`.

## Saved state and Edit in Studio

- `save_state` writes designs, settings, alarms, collections, favorites and shortcut overrides into their own tables. Every other top-level part of the state — `marketplace` (install records, sources, shaders, catalogs), `components`, `history`, `lastBackupAt` and future keys — is stored in the `state_extra` table as one JSON value per key. `load_state` merges those keys back, so marketplace installs, your own reusable components, plugin shaders, version history and the backup timestamp survive restarts and app updates.
- Schema version 2 adds `state_extra`. On first open of a 1.3.3 database (schema version 1) the shell runs `CREATE TABLE IF NOT EXISTS state_extra` and sets `PRAGMA user_version = 2`; existing designs and settings stay in place. The tests in `src-tauri/src/db.rs` cover the save/load round trip with a marketplace install record, the migration from a v1 database, and a migration from a full 1.3.3 database followed by save, close, reopen and load. The Release workflow runs `cargo test --manifest-path src-tauri/Cargo.toml --lib` before building the installers, so the Rust tests also run in CI on the Windows runner.
- Edit in Studio from a clock window: the button calls `open_in_studio(designId)`. The shell raises the main window, emits `open-design` with the id to the main window, and the clock window closes. The main window opens that design in Design Studio. In the browser, Edit in Studio marks the clock as leaving on purpose before it leaves fullscreen, so the `fullscreenchange` handler does not run the normal clock exit and flip the view back.

## Duplicate cleanup on load (1.3.5)

- Older versions could save the same marketplace item more than once, with names like "Aurora Bokeh" and "Aurora Bokeh 2". On load, `src/services/dedupe.ts` groups library designs by base name (the name without a trailing number, lower case) plus a content fingerprint (all fields except `id`, `name`, `createdAt`, `updatedAt`, `origin` and `presetKey`). A group needs at least two designs to be merged.
- The kept copy is picked in this order: a copy whose id is in a marketplace install record's `designIds`, then a copy without a number suffix, then the oldest copy. Every other copy is removed.
- References to a removed copy are rewritten to the kept copy: favorites, collection `designIds`, `settings.defaultDesignId`, monitor assignments in `settings.monitors.assignments`, and marketplace install records (`designIds`). Duplicate ids in those lists are removed. Content that differs — even with the same base name — is never merged.
- On install, `installMarketplaceItem` checks the library for a design with the same base name and the same fingerprint. If one exists, it adopts that copy, restores the item's name and adds its id to the new install record, so no "Name 2" copy is created.
- `tests/merged-code-guard.test.ts` fails the suite if `src/services/dedupe.ts`, its wiring in `src/store/appStore.ts`, the `state_extra` schema or the Rust tests are missing. This keeps an old snapshot or docs push from silently removing merged code.

## Colour picker and Marketplace tabs (1.3.6)

- `ColorField` in `src/components/ui.tsx` draws its popover with `createPortal` into `document.body`, so it is not clipped by the scrollable Inspector panel. The button and popover refs (`btnRef`, `popRef`) are measured in `useLayoutEffect`. `pos` sets `left` and `top`: left is clamped to at least 8 px from the viewport left and at most 8 px from the right; the popover opens 6 px below the button, or above it when the bottom would pass the viewport edge, and never above 8 px. The list repositions on window resize and scroll. The CSS rule is `.colorfield-pop` (`position: fixed`, `z-index: 400`, `width: min(15rem, calc(100vw - 1rem))`, `max-height: calc(100vh - 1rem)`, `overflow-y: auto`).
- `Marketplace.tsx` has three tabs in a `Segmented` control inside `.mkt-tabs`: Designs (`counts.design`), Plugins (`counts.plugin`) and Installed (`counts.installed`). The kind filter has no "all" value: the list shows only the current kind. The search box and source filter are shown only on Designs and Plugins. `counts.installed` is the number of installed records, so installing an item raises the Installed count.
- The Release workflow runs `npm test` (vitest) after `cargo test` and before the build, so `tests/merged-code-guard.test.ts` runs in CI.

## Marketplace previews, library and Studio fixes (1.3.7)

- `src/marketplace/previews.ts` lazily downloads preview packages and keeps them in a session cache. At most four downloads run at a time; `clearPreviews()` drops the cache when the catalog is synced. `MarketplacePreview` in `src/marketplace/Marketplace.tsx` observes its card with `IntersectionObserver` and requests the package only when the card comes near the viewport. Plugin cards show a preview of the first included design and an overlay with the contents (`1 design · 1 component`, `2 shaders`); shader-only plugins list the contents by name. The search and source inputs use `className="input"`. `.mkt-card` has `padding: 0`, and `.mkt-preview` uses a 16:9 `aspect-ratio`.
- `src/library/Library.tsx` wraps each card preview in `CardPreview`: it pauses `StageSurface` while the card is offscreen and while `.page` has `.is-scrolling`. The page scroll handler sets that class during scroll and clears it 140 ms after the last scroll event. `.page` has `scroll-behavior: smooth`, and `.page.is-scrolling .design-card` turns off pointer events and hover lift.
- Imported design cards: `.design-card-foot` uses `flex-wrap: wrap`, so the five action buttons (duplicate, export, rename, delete, add to collection) and the display picker wrap inside the card instead of overflowing it.
- `src/editor/accent.ts` exports `applyAccentChange(design, fromAccent, toAccent)`: it computes the hue change and rotates every chromatic colour value in the design's elements, keeping saturation and lightness, while the canvas background and neutral colours stay the same. It is wired to the Accent color `ColorField` in `src/editor/Inspector.tsx`.
- `src/styles/clock.css` sets `animation-iteration-count: infinite` for `pulse`, `float`, `breathe` and `rotate` elements, independent of the per-element loop flag. The reduced-motion block only shortens UI toasts; it does not stop clock element animations.

## Sourcery review fixes and Utilities redesign (1.3.8)

- **Marketplace installs and duplicate cleanup (PR #7):** uninstall and reinstalling an item keep any design that another install record still references. Duplicate cleanup groups by ownership, so user designs and built-ins are never merged into an imported copy, and it remaps history snapshots and saved clock-window design ids as well as favourites, collections, default design and monitor assignments. Adoption only reuses an imported copy, includes designs staged earlier in the same package, and uses `uniqueName` when it restores a name; built-ins are never renamed.
- **Sidebar (PR #9):** the 1080px media block no longer forces the icon rail. Narrow windows start collapsed through the saved/default state, and Expand shows the full 14.25rem sidebar with labels. The brand truncates with ellipsis before the collapse button. Nav buttons have `aria-label` so Design Studio keeps its accessible name when the text is hidden. A `storage` listener follows `fsc.sidebar.collapsed` changes from other tabs. The collapsed storage chip hides only its text spans and keeps `.dot`. `.page` switches to `scroll-behavior: auto` under `prefers-reduced-motion: reduce` and `[data-reduced-motion="true"]`.
- **Marketplace previews (PR #13):** `sanitizePreviewDesign` validates each design with `validateDesign` and clears remote `image.src`/`video.src`; `sanitizePreviewPackage` skips invalid plugin designs and rejects an invalid design package. `preview.ts` keeps a generation counter so `clearPreviews()` discards in-flight results and queued jobs, and error entries are cleared after `PREVIEW_RETRY_MS` (5 s) so the card requests again. The `IntersectionObserver` in `MarketplacePreview` keeps observing and sets `playing` to the current visibility; the effect depends on the entry status so visible cards reload after a sync. `syncMarketplace` calls `clearPreviews()` whenever a sync updates a catalog.
- **Accent and animation (PR #14):** `applyAccentChange` parses hex/rgb/hsl/hsla, shifts any colour with saturation at or above 0.01, rewrites only colour-valued keys (`*color`, `fill`, `stroke`), and applies the same shift to each variant's elements and accent. `Inspector` sets `loop: looping` when the animation type changes. `clock.css` lets `data-loop` control iteration count for Rotate/Pulse/Float/Breathe, pauses `.fsc-bg-layer` and its blobs while `data-play="false"`, and no longer disables `.fsc-el` animations under `[data-reduced-motion="true"]`. `ElementView` passes `playing` through to `AudioVizView`, whose draw loop stops requesting frames when paused.
- **Utilities page:** new `UtilCard` header (icon tile, title, short description, status badge), display panel, `util-groups` sections and `.util-*` styles in `src/styles/app.css`. All timers, alarms, weather actions and `goToSettings('weather')` navigation are unchanged.

## Review triage fixes (1.3.9)

- **Settings section handoff (PR #2):** `goToSettings(section)` and direct `settings:<section>` events carry the section to Settings, in place or from another page. The shell remembers the section only when navigation is accepted; cancelling a dirty-draft prompt leaves nothing pending. A bare `settings` event opens General or consumes an accepted handoff.
- **Hour-cycle migration for existing installs (PR #4):** on first load after updating, a one-time `hour-cycle-inherit-installs` migration changes fixed `12h`/`24h` values on clocks inside installed marketplace designs to `inherit`. It covers `design.variants[].elements` too and changes only the hour-cycle key, so renames, dates and other edits stay. The marker is saved in `migrations`; an explicit cycle chosen afterwards is never changed again. The marketplace starter template now uses `inherit`.
- **Persistence (PR #5):** `load_state` returns a state when only `state_extra` rows exist. `save_state` stores a reserved `__state_revision` key and returns `{ saved, revision }`. A snapshot older than the stored revision, or one with no revision from an older build once the database has advanced, is rejected. Saves from one window are serialized; a cross-window conflict loads the newer state, three-way merges local edits (`src/services/stateMerge.ts`) and retries on the newer revision. A recovered backup is saved with `force: true`; a rejected backup restore returns false and shows an error.
- **Edit in Studio (PR #6):** `open_in_studio` numbers each request (`{ designId, seq }`), stores it and emits `open-design`. `take_pending_open_design` returns the stored request; `clear_pending_open_design(seq?)` clears only up to a sequence number so a late event cannot drop a newer request. The main window registers its live listener before taking the startup slot, then polls on focus, visibility and a 1.5 s timer so a failed emission is still consumed. A dirty same-design draft is kept (`guardOpenDesign`), a different dirty draft asks first, the confirm modal is above the clock overlay (z-index 500 vs 400), and a clock window closes only after the request is accepted and only its own labelled window.
- **Palette test (PR #10/#11):** `tests/theme-palettes.test.ts` reads colours only from the selected background type, enabled overlay and visible elements (including empty image/video fallbacks), parses hex/rgb/rgba/hsl/hsla and eight-digit hex, and ignores fully transparent or dormant colours.

## Local video backgrounds, fullscreen screensaver and per-monitor UI (1.4.0)

- **Local video backgrounds:** `save_asset` now returns `SavedAsset { id, name, kind, fileName, filePath }` and classifies extensions through `asset_kind` (`mp4`/`webm`/`mov` → `video`). The file is written to `<app data>\assets\asset-<ms>_<name>` and one metadata row goes in the SQLite `assets` table; the video bytes never enter the design JSON or `localStorage`. The frontend stores `source: 'file'`, `src: 'asset://<id>'`, the original `name`, an optional small JPEG `poster` and `stillWhenReducedMotion`. `assetProtocol` is enabled in `tauri.conf.json` with scope `$APPDATA/assets/**`; CSP already allows `asset:` and `http://asset.localhost` for images and media. On start the frontend calls `list_assets`, keeps video rows and resolves each `filePath` through Tauri’s `convertFileSrc`; a missing row or unreadable file becomes `missing`/`unreadable`, shows the error and paints the design background colour. The browser path stores the blob in IndexedDB (`fullscreen-clock-assets` → `videos`) and creates an object URL on load. `captureVideoPoster` draws the first readable frame to a small JPEG on a canvas. Studio shows the poster while loading and can show it as a still when Reduce motion is on.
- **Fullscreen screensaver:** `Settings.screensaver.mode` is `'fullscreen' | 'clock' | 'blank'`, default `'fullscreen'` for new installs; old saved values stay as they are. `ScreensaverOverlay` treats every key, mouse move, pointer, touch and wheel as exit through `bindScreensaverExit` (no `exitOnInput` check). Fullscreen mode renders the selected design edge to edge with `cursor: none`. The main window starts it from the idle timer, the Settings button or the `screensaver` shortcut event (browser also matches the local accelerator). On desktop in fullscreen mode `startScreensaver` opens one `open_clock(..., screensaver: true)` window per real display using `settings.monitors.assignments`; `open_clock` appends `&screensaver=1`, and `ClockMode` starts with the overlay active. `list_clock_windows` reports a `screensaver` flag per window; input in any saver window closes every saver window, and a failed or empty window launch closes partial windows and falls back to the main-window overlay. Input, a second hotkey press or a failed lookup cancels a pending launch, and a failed lookup keeps the tracked labels. Clock-window activity is relayed through `relay_user_activity` (`user-activity` event) to reset the main idle timer, and ordinary clock windows skip their own saver timer in desktop fullscreen mode. Launching settings with `screensaver=1` is preserved across sleep/resume. If opening windows fails, the main-window overlay is shown instead.
- **Runtime monitors and single-display UI:** the app refreshes `list_monitors` on focus, resize, visibility change, `fsc:refresh-monitors`, sleep/resume and a 15-second timer, then reconciles assignments if enabled. A failed `list_monitors` call returns no displays instead of the browser fallback, and the app keeps its last known list. Assignments are keyed by a stable `key` (sanitized monitor name + native resolution, with a suffix for identical monitors) and `reconcileAssignments` keeps assignments for absent displays and migrates old index keys, so reconnecting or reordering does not move designs. `showPerMonitorUI(monitors)` is true only for more than one display; Settings hides the per-display “Displays and clock windows” card and the General Monitors card, and Library hides its card display picker and “Display…” button when false. Saved clock windows and open clock windows management stay available on a single display. Library and Settings receive the app’s live display list as a prop. The browser `listMonitors()` returns one real display by default and adds preview slots only with `?previewDisplays=N` (1–4).
- **Narrow Studio panel toggle:** `.panel-left.is-collapsed` in the ≤860 px media block now uses `display: none !important`, overriding the wrapper’s inline `display: contents`, so the Inspector is reachable at 390×844.

## Windows smoke-test checklist for 1.3.6, 1.3.7, 1.3.8, 1.3.9 and 1.4.0

Short pass after installing the 1.3.7 setup file on Windows 10 or 11:

- [ ] **Colour popover (1.3.6):** on a narrow window in Design Studio, open Background colour and an element colour near the right and bottom edges. Both stay fully inside the window, flip above when there is no room below, scroll when the window is short, and close on Escape or a click outside.
- [ ] **Marketplace tabs (1.3.6):** Designs, Plugins and Installed show the right items and counts. Search and the source filter work on Designs and Plugins and are hidden on Installed. Installing a design raises the Installed count.
- [ ] **Marketplace previews (1.3.7):** on Designs, every card that scrolls into view shows a live clock, with no card left on a loader or "Preview unavailable". Search "flip" shows Flip Studio Fern, Indigo, Lagoon and Rose with clearly different green, violet, cyan and pink colours. Plugins: Ambient Starter Kit shows its design and "1 design · 1 component"; Neon Shaders shows "2 shaders" and the names Neon Grid · Ink Flow. Installed hides search and the source filter. Sync catalog, then check previews load again.
- [ ] **Library cards and scrolling (1.3.7):** scroll the Library. Scrolling is smooth and cards do not jump. Find an imported design at the end: all five action icons and the display picker sit inside the card, with no sideways scroll. On a narrow window the footer wraps instead of overflowing.
- [ ] **Accent color (1.3.7):** open a preset in Design Studio, for example Midnight, and change Accent color from amber to a blue. The seconds and their glow change hue; the background stays the same. Change it back and the colours return.
- [ ] **Looping animations (1.3.7):** select an element, open Animation, and set Pulse. It keeps scaling after 5 seconds in Studio and after Present opens the clock full screen. Repeat with Float: it keeps moving up and down. Breathe and Rotate work the same way.
- [ ] **Utilities (1.3.8):** open Utilities. The header shows the one-line purpose, with Timers and Schedule & conditions groups and icon cards. Start, pause and reset Stopwatch, Countdown and Pomodoro; add and delete an alarm; press Weather settings and confirm Settings opens on Weather. Switch dark and light theme and narrow the window: cards stack in one column with no sideways scroll.
- [ ] **Sidebar and accessibility (1.3.8):** in a window 1080px wide or narrower, the sidebar starts as an icon rail and Expand shows the full labels; the brand does not overlap the collapse button. With the sidebar collapsed, the storage chip still shows its dot and a screen reader announces each nav button. Change the sidebar preference in a second window and confirm the first follows.
- [ ] **Marketplace previews (1.3.8):** scroll the Designs tab; cards that scroll away pause and cards scrolled back resume. Press Sync catalog and confirm previews reload. A package with an unreachable preview shows a retry after about 5 seconds.
- [ ] **Accent and animations (1.3.8):** change Accent color on a design with a saved variant and apply the variant; the variant follows the new accent. Text and element names do not change. Select Pulse and turn Loop forever off: it plays once, not forever. In Library, an offscreen audio visualizer or animated background pauses while scrolling.
- [ ] **Hour-cycle migration (1.3.9):** install a marketplace design with a clock, then update to 1.3.9. The installed clock follows Settings → Time → Hour cycle (including saved variants) without losing your renamed elements. Set it to 12h or 24h explicitly and relaunch: your choice stays.
- [ ] **Settings navigation (1.3.9):** in Utilities press Weather settings; Settings opens on Weather. With unsaved Studio edits, dispatch a Weather navigation and press Cancel; open Settings from the sidebar and it opens on General. With Settings already open, a direct `settings:weather` event switches to Weather; leaving and returning through the sidebar opens General.
- [ ] **Edit in Studio and clock windows (1.3.9):** edit a design in Studio without saving, present another design from Library, and press Edit in Studio. The confirmation is visible above the clock; Cancel keeps the clock open. On a desktop clock window, Edit in Studio opens the design in the main window and closes only that clock window; other clock windows stay. A request sent while the main window is still loading still opens the design.
- [ ] **Saving and recovery (1.3.9):** make edits in two windows; the stale window merges instead of losing the other window's designs. Restore a backup while another window saves newer data: the restore reports failure rather than false success. Recover from a corrupt state with an older backup: the recovered state is written and survives the next restart.
- [ ] **Local video background (1.4.0):** in Studio → Background → Video → Video file, pick an MP4 or WebM from disk. A first-frame poster appears, the video plays on the canvas and in Present/fullscreen, and `%APPDATA%\com.fullscreenclock.app\assets\` contains the file with a matching `assets` row in SQLite. Restart the app: the saved design still plays the video. Rename or delete the file in the assets folder and reopen: Studio and the clock show the missing-file message and the design colour instead. Turn on Settings → Appearance → Reduce motion: the clock shows the still poster rather than playing.
- [ ] **Screensaver (1.4.0):** set Settings → Screensaver → Fullscreen clock, enable it with a short idle time, and wait. The fullscreen clock appears with the cursor hidden; move the mouse and press a key: it closes immediately. Press `Ctrl+Alt+L` from the desktop: the screensaver starts; press any key or move the mouse: it exits. Start it again and press `Ctrl+Alt+L` while it is showing: it closes. With two displays, check that each display shows its assigned design’s screensaver.
- [ ] **Per-monitor assignment (1.4.0):** with one display connected, Library has no per-card display picker or “Display…” button, and Settings → Display has no “Displays and clock windows” card; Settings → General shows the single Default design picker. Connect a second display while the app is open: the Library pickers and Settings display manager appear without a restart. Unplug it: the absent display’s assignment is kept for reconnect and the single-display UI returns (Saved clock windows stays available). Assign a different design to each display, present one from the Library, and confirm each clock window opens on its own display. Reconnect or reorder displays: each design stays on the same physical display.
- [ ] **Narrow Studio (1.4.0):** at 390 px wide, “Show or hide panels” hides the left Elements shelf so the Inspector (including the new video controls) is usable; pressing it again brings the shelf back.

## Automatic backups

- Every automatic or manual state backup is a JSON file in `%APPDATA%\com.fullscreenclock.app\backups\`, named `backup-<unix millis>-<reason>.json` (`reason` is `auto`, `manual`, `pre-restore` or `pre-import`).
- `create_backup` writes the snapshot atomically (temp file + rename), checks that it is valid JSON, keeps at most `keep` files and returns its metadata. `list_backups` returns the backups newest first. `read_backup` returns the stored JSON. `delete_backup` removes one file.
- The SQLite database backup commands (`backup_database`, `restore_database`) are separate and still write to `Documents\FullscreenClock\Backups\`.

## Sleep/resume handling

- A background thread in `lib.rs` checks the wall clock once per second. A gap over 5 seconds (or a backwards jump) means the machine resumed from sleep.
- On resume the shell sends the `system-resume` event to every window and calls `refresh_clock_windows` so clock windows go back to fullscreen on their display.
- The frontend also listens to `visibilitychange`, window focus and `pageshow`, and resyncs the clock and timers when the wall clock jumps.

## Hour cycle and older designs

- From version 1.3.2 the stock presets and the marketplace designs store `hourCycle: "inherit"` on each clock element. Clock elements then follow Settings → Time → Hour cycle, so a change there applies to every design that uses the default.
- Designs that you already had before 1.3.2 keep their own stored switch. Old designs that were saved with only `format: "12h"` or `format: "24h"` are migrated to that explicit value (not "App"), and designs you copied or imported with an explicit 24h or 12h value keep it. This is on purpose: an existing design does not change its look after the update.
- To make an element follow the app setting again: open the design in Studio, select the clock element on the canvas (or in Layers), open Inspector → Time → Hour cycle, and choose **App**. The options are App, 24h and 12h. Save the design. Clock Mode and the installed Windows app then use the Settings → Time → Hour cycle value for that element.

### 12-hour and 24-hour mode in every renderer

Settings → Time → Hour cycle is a single app setting, and every clock renderer now reads it. Rule: in 12-hour mode every view that shows a clock time also shows an AM/PM cue; in 24-hour mode no view shows AM or PM.

| Renderer | 12-hour mode | 24-hour mode |
| --- | --- | --- |
| Digital Clock (also in Midnight, Terminal and other presets) | 1–12 hour, optional leading zero, AM/PM label after the digits (always shown in 12h; the old per-element "Show AM / PM" toggle was removed). | 0–23 hour, no AM/PM. |
| Flip Clock | Split-flap digits for the 1–12 hour plus a small split-flap AM/PM card at the right end of the row, in the same card colour, top-flap tint and hinge style as the digits. | Same layout as before 12-hour support: digits only, no AM/PM card. |
| World Clock rows (Futuristic, etc.) | 1–12 hour with a small AM/PM label after the time. The date line under the clock holds only the date; it never embeds a time or a period. | 0–23 hour, no AM/PM. |
| Ambient Widgets (Sun arc, Moon phase, Calendar month) | Sun-arc sunrise and sunset times carry AM/PM (for example `5:55 AM`). Moon phase and calendar month show no clock time. | Sunrise and sunset without AM/PM (for example `05:55`). |
| Binary Clock (BCD, Binary 5, Binary 6) | Encodes the 1–12 hour (midnight and noon = 12) and shows a small AM/PM label beside the dots. Choose Hour cycle → App / 24h / 12h in Inspector → Time. | Encodes the 0–23 hour, no AM/PM label. |
| Word Clock (phrase mode) | Speaks the 1–12 hour ("It is five past three") and adds a small AM/PM chip in the highlight colour at the end of the phrase. | Speaks the 0–23 hour ("It is five past fifteen", "It is fourteen o'clock"; next hour rolls over at midnight) and adds no period. Choose Hour cycle → App / 12h / 24h in Inspector → Time. |
| Word Clock (English letter grid, OLED) | Lights the words and the AM or PM letters in the top row. | The letter grid has no 24-hour row, so in 24-hour mode the clock speaks the 24-hour phrase instead (same words, no period). This is deliberate; see the owner decisions below. |
| Analog Clock | The dial is always a 12-hour dial. Inspector → Dial → AM / PM indicator has three states: **Auto** (default) shows a small AM/PM label between the pivot and the 6 numeral when the app hour cycle is 12h; **On** always shows it; **Off** never shows it. | The dial stays a 12-hour dial and is unchanged with the default Auto. On shows the real AM/PM; Off never shows it. |

How to tell morning from afternoon without a period: on a plain 12-hour analog dial you cannot, from the dial alone. Read the date line (today vs tomorrow), the progress ring or the sun arc, or set the analog AM/PM indicator to Auto or On. On the Word Clock phrase the 12-hour period chip is always shown; on the English letter grid the AM/PM row is always lit.

Decisions taken in 1.3.3 (owner):

- English 24-hour wording drops "o'clock": exact hours use "hundred" ("It is fourteen hundred", "It is twenty one hundred"), 5 minutes past uses "oh five" ("It is fourteen oh five"), and later minutes keep "past" / "to" with 24-hour hour words ("It is ten past fourteen", "It is quarter to twenty one"). The 12-hour wording is unchanged ("It is two o'clock").
- The English letter grid stays 12-hour only and falls back to the phrase view in 24-hour mode. There is no separate 24-hour grid.
- The analog AM/PM indicator is the three-way setting Auto / On / Off, default Auto. Auto shows the label only when the app hour cycle is 12h, so 24-hour mode keeps the same dial as before. On shows it in both cycles, Off never shows it.

## Hour-cycle migration, portable design files and polish (1.5.0)

- **Why 12-hour still showed 24-hour.** Pre-1.5.0 custom and user designs could keep an explicit `hourCycle: "24h"` (or word-clock `mode: "24h"`) in its element config. The renderer correctly treated that as the design's own choice, so Settings → Time → Hour cycle could not change it. The 1.3.9 `hour-cycle-inherit-installs` migration only covered installed marketplace designs.
- **1.5.0 fix.** On state load, `HOUR_CYCLE_ALL_MIGRATION = 'hour-cycle-inherit-all-designs'` runs once. `migrateAllHourCycles` in `src/store/appStore.ts` rewrites clock elements and saved variants of every non-built-in design that is not owned by a marketplace install record to `inherit`; built-ins already inherit and are skipped. A format chosen after that marker is written is kept on purpose. The marker is stored in the saved `migrations` list and persisted immediately on first launch after the update.
- **Own format is visible, not silent.** `src/clock/hourCycle.ts` provides `ownHourCycle`, `inheritHourCycle`, `inheritDesignHourCycles`, `designOwnHourCycles` and `hourCycleLabel`. Library cards add `· Own 24-hour format` (or 12-hour) to the badge; Settings → Time lists the designs that ignore the setting; Design Studio shows a banner with the count and a **Use app setting** button, and the Inspector shows the same notice for a selected clock element with the action. Choosing it sets the element to `inherit` in the draft; saving writes the change.
- **Portable design files.** `src/schema/portable.ts` holds the limits (`MAX_LIBRARY_DESIGNS = 200`, `MAX_VIDEO_BYTES = 48 MB`, `MAX_PORTABLE_FILE_BYTES = 72 MB`), strict base64 decoding, MP4/MOV `ftyp` and WebM EBML sniffing, embedded image checks (raster magic bytes and SVG script/foreignObject/`on*` rejection), asset reference collection and remapping. `src/schema/io.ts` exports `kind: "design"`, `kind: "designs"` and `kind: "bundle"` files with optional `assets`, validates the whole file before returning, and refuses plugins, future schema versions, other apps, broken entries and design sets over 200 with one plain `error`. `src/services/portable.ts` reads local videos (IndexedDB blobs in the browser, asset files through the Tauri bridge on Windows), embeds them as base64 and on import stores them under fresh ids, remaps base and variant references, adds the designs, restores bundle collections/alarms, and rolls back newly stored videos and changes nothing when validation or storage fails. The library capacity check lives in `libraryCapacityError` and is enforced by both `importPortableText` and `installMarketplaceItem`.
- **Desktop export size.** `write_export` in `src-tauri/src/commands/filesystem.rs` now allows 72 MB so one 48 MB video (about 64 MB as base64) plus design JSON can be written. This is compiled and tested only in the Release workflow on `windows-latest`; there is no local Rust toolchain.
- **Single-display cards and quiet polish.** `savedWindowDisplayOptions` in `src/services/monitors.ts` returns one **This display** option (or the real monitor name) on a single display and the Select is disabled, so the same screen is no longer listed twice. The card description drops “display” when it is fixed. Backup list/action failures show plain inline/toast errors; the Open clock windows card shows a retry notice if listing fails; Library empty states distinguish a search/filter miss from an empty library; Library cards are `role="group"` with real buttons inside, and `.design-card:focus-within .design-card-hover` reveals the hover controls for keyboard focus.
- **Not checked on a Windows PC:** real portable export/import through `write_export`, `save_asset`, `list_video_assets` and file dialogs; reading a 48 MB local video from `%APPDATA%\com.fullscreenclock.app\assets\`; multiple saved clock windows restored at launch on one or more displays; and the 72 MB export limit in the installed app. These paths are covered by unit/integration/source tests and the Release CI build only.

## Build requirements (Windows 10/11, x64)

1. Windows 10 (1903+) or Windows 11.
2. Microsoft C++ Build Tools with the "Desktop development with C++" workload (MSVC toolchain).
3. Rust stable with the `x86_64-pc-windows-msvc` toolchain (`rustup default stable-msvc`).
4. Microsoft Edge WebView2 Runtime (pre-installed on Windows 11; the installer can bootstrap it on Windows 10).
5. Node.js 20 or newer.

## Build steps

```powershell
npm install
npm run build          # type-check and build the web UI into dist/
npm run tauri build    # builds the Rust shell and the installers
```

`npm run tauri build` runs `npm run build` again through `beforeBuildCommand`.

Output files:

- NSIS installer: `src-tauri\target\release\bundle\nsis\Fullscreen Clock_1.0.0_x64-setup.exe`
- MSI installer: `src-tauri\target\release\bundle\msi\Fullscreen Clock_1.0.0_x64_en-US.msi`
- Unpacked app: `src-tauri\target\release\fullscreen-clock.exe`

For development with hot reload: `npm run tauri dev`.

## What the installer does

- NSIS installs for the current user only (no administrator prompt), adds Start menu and Desktop shortcuts, registers an uninstall entry in "Apps & features", and removes app files on uninstall.
- The MSI is an alternative enterprise-friendly package.
- User data (`fullscreen-clock.db`, `assets\`) lives in `%APPDATA%\com.fullscreenclock.app` and is kept after uninstall.
- The installers are not code-signed yet. Until they are signed with an EV or OV certificate, Windows SmartScreen shows a warning. Sign both the app executable and the installers before public release.

## Manual test checklist on Windows

These items need real Windows hardware and cannot be verified on Linux:

1. **Installer**: build both installers, install, launch from Start menu, uninstall, confirm the app is removed and user data stays.
2. **Persistence**: create a design, save, quit, relaunch, confirm the design, settings, alarms and imported fonts are still there (`%APPDATA%\com.fullscreenclock.app\fullscreen-clock.db`).
3. **Tray**: close the main window, confirm it hides to the tray and keeps running. Test every tray menu item. Confirm Quit closes clock windows too.
4. **Global shortcuts**: press `Ctrl+Alt+F` from another app; a fullscreen clock opens. Press `Ctrl+Alt+Space`; the hub shows. If another app owns a shortcut, registration returns an error and the Settings screen shows it.
5. **Multi-monitor**: connect two displays with different resolutions and scale factors (for example 100% and 150%). Call `list_monitors`, open a clock on each display, assign different designs per display, then disconnect one display while a clock is open and confirm the app stays responsive.
6. **Always on top / dimming / cursor hide**: verify on a real display. ESC must always exit fullscreen.
7. **Startup**: enable "Launch at Windows startup" in Settings, sign out and back in, confirm the app starts.
8. **Notifications and alarms**: create an alarm one minute ahead, confirm the native toast and sound.
9. **Export/backup**: export a design and check `Documents\FullscreenClock\Exports\`; create and restore a database backup.
10. **Escape hatch**: with a clock fullscreen on every monitor, confirm ESC or `Alt+F4` closes only that clock window and the hub stays available.
11. **Saved state (1.3.4)**: install a marketplace design, create a reusable component, make a History version and close the app. Relaunch: the install record, component, history and backup timestamp are still there. Update from 1.3.3 with existing designs and settings: the database migrates to schema version 2 and the designs stay intact.
12. **Edit in Studio (1.3.4)**: open a clock window with Present or `open_clock`, then press Edit in Studio. The main window comes to the front, Design Studio opens the same design, and the clock window closes.
13. **Duplicate cleanup (1.3.5)**: with an older library that shows "Name" and "Name 2" copies of one marketplace design, relaunch after updating. The Library shows one copy, a favorite or monitor assignment on the duplicate still points at it, and reinstalling the item keeps one copy with the item's name.
14. **Colour picker (1.3.6)**: in Design Studio on a narrow window, open the Background colour and an element colour near the right and bottom edges. The popover stays fully inside the window, opens above the button when there is no room below, and scrolls when the window is short. A click outside or Escape closes it.
15. **Marketplace tabs (1.3.6)**: the Designs, Plugins and Installed tabs show their counts and only that kind of item. Search and the source filter work on Designs and Plugins and are hidden on Installed. Installing a design raises the Installed count.
16. **Marketplace previews (1.3.7)**: scroll the Designs tab and confirm each card that comes into view shows a live clock preview. Search "flip" and confirm the four Flip Studio palettes have different colours. On Plugins, confirm Ambient Starter Kit shows a preview with "1 design · 1 component" and Neon Shaders shows "2 shaders".
17. **Library cards and scrolling (1.3.7)**: scroll the Library and confirm it moves smoothly and does not jump. Confirm an imported design card shows all five action icons and the display picker inside the card, with no sideways scroll.
18. **Accent color (1.3.7)**: in Design Studio, change Accent color on a preset. Element text, glow and accents change hue; the canvas background does not.
19. **Looping animations (1.3.7)**: set an element animation to Pulse and to Float. Both keep moving after 5 seconds in Studio and in Present / full screen.
20. **Utilities redesign (1.3.8)**: the page shows the Timers and Schedule & conditions groups with icon-led cards, status badges and readable display panels in dark and light theme at wide and narrow widths. Start/pause/reset each timer, add and delete an alarm, refresh Weather, and confirm Weather settings opens the Weather section in Settings.
21. **Sidebar at narrow widths (1.3.8)**: resize the window to 1080px or less. The sidebar starts collapsed; press Expand and the full labels appear without the brand overlapping the toggle. Collapse it and confirm the storage dot stays visible and nav buttons remain named for assistive technology. Change the sidebar preference in a second window and confirm the first window follows.
22. **Marketplace preview safety and retry (1.3.8)**: cards scrolled away stop animating and resume when scrolled back; Sync catalog clears previews and visible cards reload; a transient preview failure retries after about 5 seconds; a package with a malformed preview shows a placeholder instead of breaking the page; a preview design with an external image background does not request that host.
23. **Accent variants and formats (1.3.8)**: change Accent color on a design with a saved variant, then apply or rotate the variant. Its colours follow the accent. Text and element names stay unchanged. An imported design using `hsl()` colours shifts hue too.
24. **Loop off and paused previews (1.3.8)**: set an element to Pulse and turn Loop forever off; it animates once. Switch to an entrance animation and confirm Loop forever is off. With Reduce motion on, element loops still play. Audio visualizer and animated background previews pause offscreen and while the Library scrolls.

25. **Hour-cycle migration (1.5.0)**: update an install that has an older custom design stored with 24-hour and Settings → Time set to 12-hour. After the update the design shows 12-hour with AM/PM in Library, Studio, Present and the screensaver. A design that deliberately keeps its own format shows `Own … format` in the Library, is listed in Settings → Time, and shows the Studio banner with **Use app setting**. Clicking it and saving makes the design follow Settings again.
26. **Portable export with a local video (1.5.0)**: add a design with a local MP4/WebM video, choose **Export set…**, tick it and export. Confirm the file is written under `Documents\FullscreenClock\Exports\` (up to 72 MB), then import it on another machine (or after clearing local data). The design imports with the video playing from a fresh asset id; a design whose video is deleted before export fails with “Export failed · A design uses a video file that is missing on this device.” and writes nothing.
27. **Broken and oversized imports (1.5.0)**: import a truncated JSON file, a file with a bad video base64/magic or a `.exe` named as video, and a valid file that would pass 200 custom designs. Each is refused with one plain error, and the library, collections, alarms and stored video files are unchanged. Import a 201-design set and confirm the “at most 200 designs at a time” refusal.
28. **Single-display cards and backups (1.5.0)**: on one display, Settings → Display → Saved clock windows shows **This display** once and disabled; Open clock windows still shows its empty state. If the backup list cannot be read, the card says “Could not read your backups: …” instead of “No backups yet”. Keyboard-tab through Library cards: focus lands on real buttons and the hover controls appear.

## What was not verified on the Linux cloud machine

- Rust compilation (`cargo check`, `cargo build`) — no Rust toolchain was available.
- Tauri API compatibility with the exact crate versions resolved by Cargo — the code follows the Tauri 2 documentation but was not compiler-checked.
- Installer generation (NSIS, MSI).
- Tray icon, startup registration, global shortcuts, native notifications.
- Real multi-monitor placement, DPI scaling and display hot-plug behaviour.
- Code signing.
