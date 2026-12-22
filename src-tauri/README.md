# Fullscreen Clock — Tauri 2 shell

This directory contains the Windows desktop shell. See [docs/WINDOWS.md](../docs/WINDOWS.md) for build steps, the command contract and the manual test checklist.

Quick map:

- `src/lib.rs` — app builder, tray, window lifecycle, command registration
- `src/db.rs` — SQLite schema, migrations and state persistence
- `src/state.rs` — shared backend state
- `src/commands/` — Tauri commands: db, display, windows, startup, shortcuts, notifications, filesystem, info
- `tauri.conf.json` — app config, CSP, NSIS and MSI installer settings
- `capabilities/default.json` — permissions for the main window and `clock-*` windows
- `icons/` — generated app icons (`node scripts/gen-icons.mjs` rebuilds them)
