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
| Global shortcuts | `src/commands/shortcuts.rs` | Defaults: `Ctrl+Alt+F` opens a clock, `Ctrl+Alt+Space` shows/hides the hub. The handler emits a `shortcut` event to the main window. |
| Notifications | `src/commands/notifications.rs` | Native toasts through `tauri-plugin-notification`. |
| Installer | `tauri.conf.json` | NSIS (per-user install) and MSI (WiX, `en-US`). |

## Frontend ↔ backend commands

`load_state`, `save_state`, `list_designs`, `get_design`, `upsert_design`, `delete_design`, `set_favorite`, `list_assets`, `delete_asset`, `backup_database`, `restore_database`, `get_shortcut_overrides`, `list_monitors`, `open_clock` (args `designId`, `monitorId`, `displayKey`, `theme`, `alwaysOnTop`), `close_clock`, `list_clock_windows`, `focus_clock`, `refresh_clock_windows`, `set_always_on_top`, `set_fullscreen`, `show_main`, `set_startup`, `get_startup`, `register_global_shortcuts`, `unregister_global_shortcuts`, `notify`, `write_export`, `save_asset`, `get_info`, `create_backup`, `list_backups`, `read_backup`, `delete_backup`.

Events sent to the frontend: `shortcut` (`{ id: "open-clock" | "show-app" }`), `navigate` (`"studio" | "library" | "settings"`) and `system-resume` (no payload; sent after sleep/resume or a clock jump).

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

## Automatic backups

- Every automatic or manual state backup is a JSON file in `%APPDATA%\com.fullscreenclock.app\backups\`, named `backup-<unix millis>-<reason>.json` (`reason` is `auto`, `manual`, `pre-restore` or `pre-import`).
- `create_backup` writes the snapshot atomically (temp file + rename), checks that it is valid JSON, keeps at most `keep` files and returns its metadata. `list_backups` returns the backups newest first. `read_backup` returns the stored JSON. `delete_backup` removes one file.
- The SQLite database backup commands (`backup_database`, `restore_database`) are separate and still write to `Documents\FullscreenClock\Backups\`.

## Sleep/resume handling

- A background thread in `lib.rs` checks the wall clock once per second. A gap over 5 seconds (or a backwards jump) means the machine resumed from sleep.
- On resume the shell sends the `system-resume` event to every window and calls `refresh_clock_windows` so clock windows go back to fullscreen on their display.
- The frontend also listens to `visibilitychange`, window focus and `pageshow`, and resyncs the clock and timers when the wall clock jumps.

## Hour cycle and older designs

- From version 1.3.2 the stock presets and the marketplace designs store `hourCycle: "inherit"` on each clock element. Digital Clock, Flip Clock and World Clock elements then follow Settings → Time → Hour cycle, so a change there applies to every design that uses the default.
- Designs that you already had before 1.3.2 keep their own stored switch. Old designs that were saved with only `format: "12h"` or `format: "24h"` are migrated to that explicit value (not "App"), and designs you copied or imported with an explicit 24h or 12h value keep it. This is on purpose: an existing design does not change its look after the update.
- To make an element follow the app setting again: open the design in Studio, select the Digital Clock, Flip Clock or World Clock element on the canvas (or in Layers), open Inspector → Time → Hour cycle, and choose **App**. The options are App, 24h and 12h. Save the design. Clock Mode and the installed Windows app then use the Settings → Time → Hour cycle value for that element.
- The same "Hour cycle" control is available for the Digital Clock and Flip Clock element types and for the World Clock element.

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

## What was not verified on the Linux cloud machine

- Rust compilation (`cargo check`, `cargo build`) — no Rust toolchain was available.
- Tauri API compatibility with the exact crate versions resolved by Cargo — the code follows the Tauri 2 documentation but was not compiler-checked.
- Installer generation (NSIS, MSI).
- Tray icon, startup registration, global shortcuts, native notifications.
- Real multi-monitor placement, DPI scaling and display hot-plug behaviour.
- Code signing.
