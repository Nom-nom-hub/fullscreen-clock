# Displays that come and go (1.12.0)

Fullscreen Clock remembers each display by its own identity, not by the order Windows lists it. This guide covers how identity works, what happens when displays change, how to read the Displays section and what to check on a real Windows PC.

## Display identity

A display identity is a fingerprint of three things:

- **Name**, cleaned for storage. For example `Dell U2723QE` becomes `Dell_U2723QE`.
- **Native size** in physical pixels, such as `3840x2160`.
- **Position** in the virtual desktop, such as `@-3840,0`.

The full key looks like `Dell_U2723QE-3840x2160@-3840,0`. Two identical monitors that report the same name, size and position (mirrored outputs) get a `-2` suffix so their keys stay unique. The Windows shell computes the same key in `src-tauri/src/commands/display.rs`; the web app computes it in `src/services/monitors.ts`.

Assignments, playlists, clock tone, always-on-top, day/night schedules and care schedules are saved under this key. The slot number (`0`, `1`, `2`) is only a session handle for opening a window; it is never part of the saved setup.

### Old saves still work

When a display change is reconciled, old keys are matched in this order:

1. Exact identity fingerprint.
2. Pre-1.12 key: name + size, such as `Dell_U2723QE-3840x2160`.
3. Old slot number (`0`, `1`, …), while that slot is present.
4. The name part, only when exactly one connected display has that name. This keeps a design on the same physical screen after a resolution or layout change.

Ambiguous names are never guessed. If a display is missing, its design or playlist is parked under the saved key and returns when that display reconnects.

## Live display changes

The app checks displays on focus, resize, visibility change, screen orientation change, the desktop `displays-changed` event, a 3-second timer and the manual **Refresh displays** button. The Windows shell also runs its own 2-second display watcher and emits `displays-changed` when the display fingerprint list changes.

On each change the pure reconciler in `src/services/displays.ts` runs:

- **Present displays** keep their design or playlist under their new identity. If a display changes resolution, the design follows the same physical display.
- **Removed displays** have their design or playlist moved to `parked` as `design:<id>` or `playlist:<id>`. The rest of the setup keeps working.
- **Returned displays** restore the parked target to the same display, even in a new slot.
- **One clock per display.** `placed` has one target per real display. Mirrored outputs that share one rectangle are de-duplicated, and every placement stays inside that display's rectangle, so no clock is off-screen and none overlaps another.
- **New displays** get the default design instead of staying empty.
- **Playlists and screensaver** follow the same identity mapping, so rotation and the per-display screensaver use the right design on each screen.

## Displays section

**Settings → Display** has a **Displays** card with one row per display:

- Connected displays show the real monitor name, native size in pixels, scaling when it is not 100%, the assigned design or playlist, clock tone toggle and, in the Windows app, **Open clock** / **Close** actions.
- A saved display that is not connected gets a dashed row with a **Not connected** badge, its saved size, what is parked for it and a **Forget** action. Forget removes the saved display and its parked setup.
- **Follow displays automatically** keeps the reconciler on. Turning it off stops automatic reconciliation; manual refresh still works.
- In the browser, `?previewDisplays=2` (up to 4) shows preview monitors so the multi-display UI can be reviewed without Windows.

The browser reports one display by default. In the Windows app the list comes from the native monitor API.

## Safe fallback

If the saved setup only points at displays that are no longer connected, the primary display would be empty. The app prevents that:

1. The primary display gets `defaultDesignId` when it is valid, otherwise the first available design.
2. A one-line notice appears above the page: **“A saved display is not connected. Showing ‘Design’ on ‘Monitor’.”**
3. **Keep this** accepts the fallback on the primary display, clears the parked and missing-display setup, and stores an acknowledgement so the notice is not shown again for that same situation.
4. When the missing display returns, the parked design is restored and the notice clears on its own.

A saved clock window that points at a missing display triggers a notice too, while clocks are placed on the displays that are connected. The app never opens a clock outside a display rectangle and never leaves the primary display with no design.

## Schema v3

State schema version is now **3**. The new `settings.monitors` fields are:

- `knownDisplays`: saved display records (key, name, size, position, scale, last seen time, primary flag), capped and sanitized on load.
- `parked`: map of display key to `design:<id>` or `playlist:<id>`.
- `fallbackNotice`: `{ id, message, at }` or `null`.
- `fallbackAck`: acknowledgement id from **Keep this**, or `null`.

A v2 save loads through `stateFromPersisted`, which adds the `displays-v3` migration marker and writes schema version 3 on the next save. Old slot-keyed assignments stay in place until display reconciliation maps them to identities. A save round-trip keeps `knownDisplays`, `parked`, `fallbackNotice` and `fallbackAck`.

## What still needs a real Windows PC

The browser build, unit tests and the cloud Linux machine cannot exercise real display hardware. See `docs/WINDOWS.md` for the full 1.12.0 list; the main items are:

- Real hot-plug, dock, undock and resolution changes with native Tauri clock windows open.
- Native monitor names and mixed DPI/resolution layout from `list_monitors`.
- Delivery of the shell's `displays-changed` event while the app is idle.
- Repositioning installed clock windows by identity after a display returns.
- Behavior when the Windows display API fails or returns an empty list.
- Screensaver windows across a display that disappears and returns.
