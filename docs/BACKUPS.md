# Backup and restore (1.13.0)

Fullscreen Clock 1.13.0 makes a complete backup of everything that makes the app yours, previews a backup before changing anything, keeps a small capped set of automatic safety copies, and repairs a restored setup so no screen breaks.

## Full backup: one file

**Settings → Storage → Full backup** exports one `.fscbackup` file. The panel shows a plain summary of what is inside and the file size before you press **Export full backup**.

The file carries:

- Designs you made or imported (built-in presets ship with the app and are not included).
- Collections and favourites.
- Playlists with their order, shape, rotation, day windows and resume position.
- Per-display setup and display identities: assignments, playlist assignments, clock tone, always-on-top, day/night schedules, always-on care schedules, saved displays (`knownDisplays`), parked displays, the fallback acknowledgement and saved clock windows.
- All app settings, shortcuts, screensaver, history, components and marketplace install data.
- Alarms.
- Timers: stopwatch elapsed time and laps, countdown duration, and pomodoro lengths, interval and completed focus sessions.

The file uses the same envelope rules as `.fsc` share files, with `kind: "backup"`:

| Field | Meaning |
| --- | --- |
| `app` | `fullscreen-clock` |
| `format` / `formatVersion` | `fsc` / `1` |
| `kind` | `backup` |
| `name` | Clear name, for example `Fullscreen Clock backup 2026-12-23` |
| `appVersion` | App version that made the file |
| `schemaVersion` | App state schema version (`4` in 1.13.0) |
| `exportedAt` | ISO date and time |
| `checksum` | `sha256:` over the canonical JSON of every other field |
| `state` | Designs, playlists, collections, favourites, history, components, marketplace, alarms, settings and timers |

On Windows the file is written to `Documents\FullscreenClock\Exports\`. In the browser it downloads to the folder your browser uses for downloads.

## Preview, then restore

Drop a `.fscbackup` file on the backup panel in **Settings → Storage**, or press **Choose file…**. The import box also accepts `.fsc` share files, design exports and older backup bundles; those keep the existing import preview.

Before anything changes, the restore preview shows:

- The backup name, when it was made, the app version, the schema version and the file size.
- Whether the checksum is valid: **Checksum verified**, **Checksum mismatch** or **Checksum missing**.
- Plain warnings with a single next step for a newer backup format, a newer schema (made by a newer app version), a changed or damaged file, or a file that is not a backup.
- What the file holds: designs, playlists, collections, alarms, saved displays and timers.
- How many designs are new to your library and how many already exist.

Nothing is changed until you press the confirm button. A file with a bad checksum, a missing checksum, a newer schema or a newer format cannot be restored; the confirm button stays disabled and the warning says why.

### Replace everything or merge

| Mode | What it does |
| --- | --- |
| **Replace everything** | Swaps your whole setup for the backup: designs, settings, alarms, collections, playlists, displays and timers. |
| **Merge** | Adds designs from the backup that are not in your library yet (same id or same name counts as existing). Your current settings, alarms, collections, playlists, displays and timers stay as they are. The library limit of 200 custom designs still applies; extra designs that do not fit are skipped and reported. |

Both modes take a **Before restore** safety copy of the current setup first, so you can go back from **Automatic safety copies**.

## Self-repair after restore

A restored setup can point at designs, playlists or displays that are not there (for example a backup from another PC with fewer designs). The restore repairs itself:

- Missing design ids are removed from collections, favourites, version history, the default design, per-display assignments, day/night schedules, saved clock windows and parked targets.
- Missing design ids and windows are removed from playlists; a playlist with no designs left is dropped, and display assignments that pointed at it are removed.
- The default design falls back to a built-in preset (or the first available design) when the saved default is missing.
- A one-line note above the backup list reports what was removed, for example **“Removed 3 missing design links and 1 empty playlist.”**

Displays follow the 1.12.0 rule. Saved display identities stay in place; displays that are not connected now are parked and return when they reconnect. If the primary display would be empty, it gets the default design and the one-line fallback notice with **Keep this** appears above the page.

## Automatic safety copies

**Settings → Storage → Automatic safety copies** keeps a small local set of copies:

- The app takes a copy on a timer while it is open (default every 15 minutes) after data changes. It also takes a **Before restore** copy before any restore.
- Each row shows the date and time, the reason, the number of designs and the size, with a one-click **Restore** button and a delete button. Restoring a copy also takes a safety copy of the current setup first.
- **Copies to keep** caps the count (1 to 50, default 10). **Total size cap** caps the total size in MB (1 to 500, default 50). The oldest copy is removed first; the newest copy is always kept so a backup is never impossible.
- If the saved state cannot be read at start, the newest readable copy is restored automatically.

Where the copies live:

- **Windows app:** the `backups` folder in the app data folder (`%APPDATA%\com.fullscreenclock.app\backups`). `create_backup` enforces the count and total size on disk.
- **Browser build:** this browser’s own local storage (shared with the app; browsers usually allow about 5 MB). Settings says this plainly. Export a full backup to keep a copy you can move to another device or browser.

## Schema v4

App state schema version is now **4**. The `backups-v4` migration marker records the change on load. New in v4:

- `settings.backups.maxTotalMB`: total size cap for local safety copies (1 to 500, default 50).
- `timers`: saved stopwatch, countdown and pomodoro snapshot, saved with the state and carried by every backup and safety copy.

A v3 save (or older) loads through `stateFromPersisted`, gets the `backups-v4` marker, fills the default size cap and timer snapshot, keeps every existing field and writes schema version 4 on the next save. A save round-trip keeps displays, playlists, timers and backup settings.

## Limits and safety

- A backup file is plain JSON: no code, no scripts and no remote fetches on restore. It is parsed and validated before anything changes.
- One backup file can be at most 72 MB.
- Checksums use the same pure TypeScript SHA-256 and canonical JSON as `.fsc` share files.

## What still needs a real Windows PC

The browser build, unit tests and the cloud Linux machine cannot exercise the desktop shell. See the 1.13.0 section in `docs/WINDOWS.md`; the main items are:

- Exporting a full backup through `write_export` into `Documents\FullscreenClock\Exports\` and restoring it in the installed app.
- Picking and dropping a file in the WebView2 window.
- The `backups` folder on disk being pruned by both count and total size.
- Restoring a 1.12.0 or older backup into 1.13.0 and the schema v3 → v4 save.
- The installed 1.13.0 update over 1.12.0 and the unsigned SmartScreen warning.
