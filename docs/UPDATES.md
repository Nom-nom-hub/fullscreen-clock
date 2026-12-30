# Updates

Fullscreen Clock updates itself from GitHub Releases. The public repository is <https://github.com/Nom-nom-hub/fullscreen-clock>.

## What is new in 1.14.1

- **Help links now open in your browser.** Clicking a guide link on the Help page in the Windows app opens it in the default browser instead of doing nothing. The desktop app can open only https links for this repository. In a normal browser tab the link works as before.

## What is new in 1.14.0

- **The Celsius / Fahrenheit switch now works.** Settings → Weather sets the unit for every Weather element, including built-in presets and saved designs, in the browser and the Windows app. A separate per-element unit could disagree with Settings before; it is gone, and the app setting is the one place to choose °C or °F.
- **A Help page in the app.** The sidebar has a Help item, and pressing `?` outside a text box opens it. Six short cards cover building a design, going fullscreen, using displays, playlists, backups, and keys and settings, with links to the full guides.
- **Change designs from the keyboard in Clock Mode.** `Ctrl+Right` and `Ctrl+Left` move to the next or previous design, or the next or previous playlist item. Both are shown in Settings → Shortcuts and can be changed there.
- **Display fixes.** Removed displays no longer let their clocks stack on the primary clock; clocks follow the right display by identity; a temporary fallback on the primary display goes away when the missing display returns unless you chose **Keep this**; playlists win over a design on the same display; and the screensaver picks up a display added while it is running.
- **Cleaner video imports and previews.** Picked video imports are guarded against cleanup in another window, offscreen Library previews unmount, and Present mode shows a loading screen that can still be exited while the clock loads.

See [HELP.md](HELP.md) for the plain guide.

## What is new in 1.13.0

- **Full backup in one file.** Settings → Storage exports one `.fscbackup` file with designs, collections, playlists, per-display setup and display identities, settings, alarms and timers. It carries a clear name, the app version, the schema version and a SHA-256 checksum, and the panel shows what is inside and the size before you export.
- **Preview before anything changes.** Drop or pick a backup file to see what it holds, how many designs are new, when it was made, whether the checksum is valid, and plain warnings for newer-schema or damaged files. Then choose **Replace everything** or **Merge** (adds missing designs and keeps current settings). Nothing changes until you confirm.
- **Automatic safety copies with a cap.** A small local set of copies runs on a timer while the app is open, with date, size and one-click restore in Settings. Count and total size are capped so the set never grows without bound. In the browser build the copies live in this browser’s own local storage, and Settings says so plainly.
- **Restore repairs itself.** A restored setup that points at missing designs, playlists or displays drops those links with a one-line note, and the 1.12.0 display rule still applies: missing displays are parked and the primary display gets the safe default with **Keep this**.
- **Schema v4.** State saves under schema version 4 with a v3 → v4 migration. Timers and the backup size cap are saved with your setup.

See [BACKUPS.md](BACKUPS.md) for the full guide.

## What is new in 1.12.0

- **Displays have their own identity.** A design or playlist is saved against the display's name, size and position, never its slot number. Undock, redock, swap ports or rearrange monitors: the big left screen gets its own clock back and never inherits another display's design.
- **Live display changes.** Clocks, playlists and the screensaver are re-placed when displays are added, removed, hot-plugged or change resolution. One clock per display, no overlaps, no off-screen clocks and no empty display. A missing display keeps its design parked until it returns.
- **A clear Displays section.** Settings → Display lists each connected display by its real name and size, the design or playlist assigned to it and its open clock windows. Saved displays that are not connected get a short note and a **Forget** action.
- **Safe fallback.** If a saved setup points only at missing displays, the primary display shows a sensible default and a one-line notice explains why, with **Keep this**. Missing or odd display APIs degrade to the primary display instead of failing.
- **Schema v3.** New display state saves under schema version 3 with a v2 → v3 migration. Library, playlists, sharing and always-on care keep working.

See [DISPLAYS.md](DISPLAYS.md) for the full guide.

## What was new in 1.11.0

- **One-file `.fsc` share.** Share one design, a collection or a whole monitor playlist as one `.fsc` file with a clear name, app version, schema version and checksum. The playlist panel has its own **Share** button.
- **Drag, drop and confirm.** Drop a `.fsc` file on the Library to see a preview card with checksum status and name-clash choices before installing. Broken, foreign and newer-schema files get plain errors; nothing is executed.
- **Clipboard sharing.** **Share → Copy as text** copies a design for a chat or email; **Paste** reads it back and opens the same preview and confirm flow.
- **Prepare for marketplace.** Validate a design with the same rules as the marketplace workflow and write a submission folder with `designs/<id>.json`, a generated `preview.png` and `catalog-entry.json`.
- **Windows `.fsc` file association.** Opening a `.fsc` file from Windows (at launch or in a running app) lands on the install confirm. A real Windows PC is still needed to prove Explorer registration and second-instance forwarding.
- **First-run polish.** A fresh Library shows a welcome card with one next step, and empty states have real actions instead of a dead end.

See [SHARING.md](SHARING.md) for the full guide.

## What was new in 1.10.0

- **Settings → Always-on care.** Pixel shift, night dimming and screen off hours, each with a real switch and values per display.
- **Pixel shift is on by default** for fullscreen clock windows: a small stepped move once a minute, with an independent phase per display and a 2–20 px amount setting.
- **Night dimming per display** with start and end times, a target dim amount, a smooth ramp and a warm colour-temperature layer. Preview the target effect in Design Studio with the moon button.
- **Screen off hours per display** blank the clock to black outside chosen hours and turn it back on by itself, including after sleep. Any input shows the clock for a minute; Esc always exits.
- **Faster long idle runs.** The shared time service uses a boundary timer instead of a frame loop for ordinary clocks, and progress elements no longer force layout every frame.

See [ALWAYS-ON.md](ALWAYS-ON.md) for the full guide.

## What was new in 1.9.0

- **One design for every screen shape.** Elements have layout rules for **wide** (16:9 and wider), **square-ish** (4:3 and 16:10) and **portrait** (3:4 and taller). A shape without a rule scales and centers the design uniformly and never stretches it.
- **Studio → Layout → Responsive layout.** Pin an element to center, edges or corners; scale with the shortest side, width or height; set min/max size; hide it on a shape; and keep it inside the safe area. Controls show only when they matter.
- **Shape preview.** Wide, Square-ish and Portrait buttons switch the canvas preview and the safe-area guide. Only Wide moves or resizes the base design.
- **Safe area per shape.** On by default and shown in Studio while editing only. Edit the insets in **Design → Safe area**.
- **Built-ins and marketplace.** All 12 presets ship with real rules. Marketplace designs without rules use fallback scaling.
- **No data loss.** The design schema moves to version 2. Version 1 designs migrate when loaded; layout rules and safe areas survive export and import.

See [LAYOUT.md](LAYOUT.md) for the full guide.

## What was new in 1.8.0

- **Design playlists.** Put several designs on one display. Choose **Rotate** every 1, 5, 10, 15, 30 or 60 minutes, or **Follow the day** with a time window for each design.
- **Library → Playlists.** Create, rename, reorder, add or remove designs, delete a playlist, and see the next design with a preview.
- **Settings → Display.** Each display can show one design or one playlist. Clock Mode and the screensaver follow the playlist, and design changes cross-fade with no blank frame.
- **Safe behaviour.** A deleted design is skipped, a restart resumes where it left off, a one-design playlist behaves like a fixed design, and no rotation timer runs without a visible clock.

See [PLAYLISTS.md](PLAYLISTS.md) for the full guide.

## What was new in 1.7.2

- The light theme is easier to read. Text, labels, badges and buttons now have stronger contrast.
- Focus rings are visible again on primary buttons, sliders and selected cards.
- The About page now shows the correct app version.

## What was new in 1.7.1

- Saved clock windows now stay on the right monitor when Windows reorders displays.
- Imported designs no longer lose videos that are only used in a variant.
- A video removed during an import is no longer deleted while the import is running.
- A failed video no longer retries in a loop.

## How an update works

1. In the Windows app, open **Settings > About** and press **Check for updates**. The app also checks once when it starts.
2. The app downloads the update manifest from `https://github.com/Nom-nom-hub/fullscreen-clock/releases/latest/download/latest.json`.
3. If the manifest shows a newer version, the app downloads the installer listed in it.
4. The app checks the installer against the public key in `src-tauri/tauri.conf.json` before it installs. An unsigned or changed file is rejected.
5. After the install, the app offers **Restart to update** and reopens on the new version.

Updates apply only to the Windows app. The browser build has no installer and always runs the code it was opened with.

## Upgrading from an older version

Version 1.11.0 keeps your data when you install it over 1.5.0 through 1.10.0. The library, collections and their order, playlists, saved clock windows, per-display assignments, day/night schedules and all care settings stay as they were. Existing JSON exports and backup bundles still import. Version 1 designs migrate to schema version 2 when loaded.

To check an upgrade:

1. Install 1.11.0 over the older version. Windows SmartScreen may show a prompt because the installer is still unsigned; choose **More info > Run anyway**.
2. Open **Library**. Confirm your custom and imported designs are there, and that each collection and playlist still has the same designs in the same order.
3. Open **Share**. Export one design, a collection and a playlist as `.fsc` files, then drop one back onto the Library and confirm the preview and install.
4. Copy a design as text with **Share → Copy as text**, then open **Paste** and read it back.
5. On a design card, open **Prepare for marketplace** and confirm validation passes after you fill the author, then use **Write submission folder** in the Windows app.
6. Double-click a `.fsc` file in Explorer with the app closed and with it already running; both should land on the install confirm. This step needs a real Windows PC.
7. Open **Settings > Always-on care** and confirm pixel shift, night dimming and screen off hours still have their saved values.

## Publish a new version

1. Raise the version number in all three files. They must match:
   - `package.json` (`version`)
   - `src-tauri/tauri.conf.json` (`version`)
   - `src-tauri/Cargo.toml` (`version`)
2. Commit and push the change to `main`.
3. On GitHub, open **Actions > Release > Run workflow** on `main`. You can also push a tag `vX.Y.Z` to start the same workflow.
4. The workflow builds the NSIS installer, the MSI and the update files on a Windows runner. It makes a release `vX.Y.Z` and attaches `latest.json`, the installers and their `.sig` files. The upload tool changes spaces in asset names to dots, so the assets are named `Fullscreen.Clock_<version>_x64-setup.exe` and the URL in `latest.json` uses that dotted name.
5. Installed apps see the new release on the next check.

The workflow needs two secrets. `GITHUB_TOKEN` is provided by GitHub. `TAURI_SIGNING_PRIVATE_KEY` holds the updater private key. Add it under **Settings > Secrets and variables > Actions** in the repository.

## Signing key

The updater key pair was made with `tauri signer generate`. The public key is in `src-tauri/tauri.conf.json` under `plugins.updater.pubkey`. The private key is in the GitHub secret `TAURI_SIGNING_PRIVATE_KEY` and is not in the repository. Keep a copy of the private key in a safe place. If it is lost, a new key pair makes the next release unable to update older installs; users must install it by hand once.

## Limits

- The app installer is not code-signed yet. Windows SmartScreen shows a warning when someone runs the installer for the first time.
- On Windows the updater installs the NSIS setup file (asset name `Fullscreen.Clock_<version>_x64-setup.exe`). The NSIS install mode is per-user, so Windows shows no administrator prompt.
- A release must stay published and marked **latest** for the update check to find it. Draft and pre-release builds are ignored by `releases/latest`.
- The release workflow built and signed the v1.0.0 installers and manifest, and the manifest and asset URLs answer with HTTP 200. The in-app update flow itself is not yet tested on a real Windows 10 or 11 PC.
