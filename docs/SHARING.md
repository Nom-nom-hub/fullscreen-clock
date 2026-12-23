# Sharing designs, collections and playlists

Fullscreen Clock 1.11.0 moves designs between machines with one `.fsc` file. The file is plain JSON: it carries data, never code, and nothing in it is executed.

## What is an `.fsc` file?

An `.fsc` file is one self-contained share file with:

- a clear **name** and kind: one design, a collection, or a monitor playlist;
- the **app version** that made it (`appVersion`) and the **design schema version** (`schemaVersion`, currently 2);
- the share format version (`formatVersion`, currently 1);
- a **SHA-256 checksum** over the whole document (every field except `checksum`, in sorted-key JSON);
- the design or designs, any video files they use, and for a collection or playlist the membership, order, shape, rotation interval and day windows.

The envelope looks like this:

```json
{
  "app": "fullscreen-clock",
  "format": "fsc",
  "formatVersion": 1,
  "appVersion": "1.11.0",
  "kind": "design",
  "name": "Minimal",
  "schemaVersion": 2,
  "exportedAt": "2026-12-23T12:03:10.483Z",
  "formatPolicy": "preserve",
  "design": { "...": "..." },
  "checksum": "sha256:..."
}
```

Existing JSON exports and backup bundles still import exactly as before. An `.fsc` file is recognised by `format: "fsc"` and its checksum.

## Export a share

- **One design:** Library → **Share** → Design, or the share icon in a design card footer. “Copy as text” puts the same `.fsc` content on the clipboard.
- **A collection:** Library → **Share** → Collection. The designs travel in collection order and the receiver gets a matching collection.
- **A whole monitor playlist:** Library → Playlists → select a playlist → **Share**. The share keeps the playlist name, shape (rotate or follow the day), rotation interval, order and day windows.
- **Where it goes:** the desktop app writes the file to `Documents/FullscreenClock/Exports` (same folder as other exports) and shows the path. The browser build downloads it.
- **Size:** up to 72 MB per share, and at most 200 designs. Video files used by the designs travel inside the file. Built-in presets travel as copies.

## Install a share

1. **Drag and drop** the `.fsc` file onto the Library window, or use **Paste** for clipboard text, or **Import** and pick the file.
2. A preview card shows the design(s), the share kind, the app version, schema version and “Checksum verified”.
3. Review name clashes. A matching custom design can **Keep both** (renamed copy), **Replace** (keeps id, collections, displays and saved windows), or **Skip**. A built-in preset is never replaced.
4. Press **Install**. Collections are added or merged by name; playlists are added as a new playlist (renamed with a suffix if the name already exists). Nothing changes until you confirm.

Plain-language errors appear for:

- a file that is not a `.fsc` share (foreign app, JSON, image or other file);
- a damaged file or one edited after sharing (checksum mismatch, missing checksum, bad playlist details);
- a newer share format or newer design schema, with “Update Fullscreen Clock, then try again”;
- an empty file or one over 72 MB.

Unknown extra fields in an otherwise valid share are ignored.

## Clipboard

**Share → Copy as text** copies the full `.fsc` document as text. **Paste** reads the clipboard or accepts text pasted into the box (Ctrl+V), then runs the same preview, checksum and confirm flow. If a browser blocks or stalls clipboard access, a plain message tells you to paste the text into the box instead; the dialog never stays stuck.

## Prepare for marketplace

On any design card, the package icon opens **Prepare for marketplace**. It:

- fills name, package id, version, author, description, license and tags, with the id slugged from the name and editable;
- generates a real 1200×675 PNG preview (`preview.png`) from the design;
- validates the package with the same rules as the marketplace workflow: structure, safe asset URLs, element and variant limits, layout and timeline rules, no inline event handlers or scripts, unique id and name, no built-in preset names;
- writes `Documents/FullscreenClock/Marketplace/<id>/designs/<id>.json`, `<id>/preview.png` and `<id>/catalog-entry.json` in the desktop app, matching the existing `marketplace/submissions/designs/<id>.json` layout. The browser build validates live and downloads the three files.

The dialog lists every validation problem and disables writing until the package passes. A blank design needs at least one element, and an author is required.

## Windows `.fsc` file association

The Windows installer registers `.fsc` with Fullscreen Clock. When a `.fsc` file is opened from Explorer:

- if the app is not running, the path arrives as a launch argument and the Library opens on the install confirm;
- if the app is already running, the single-instance plugin forwards the path to the main window, brings it forward and opens the install confirm.

The shell only passes a path to the frontend; the file is read as text, checked (extension, size, UTF-8, format, checksum), and never executed. This behaviour is covered by Rust unit tests and the Windows build in CI, but it still needs a real Windows PC to prove Explorer double-click, installer registration and second-instance forwarding end to end.

## First-run

A fresh Library (no custom or imported designs yet) shows a welcome card above the twelve presets with one clear next step: start a blank design, import or drop a `.fsc`, or open the Share dialog to see how sharing works. The empty search/filter state offers **New design** and **Clear filters**, and the no-designs state offers **Start a blank design**, **Import a file**, **Share a design** and a reminder that a `.fsc` share can be dropped on the window.

## Tests and limits

- New `tests/rel111-sharing.test.ts` covers checksum maths, export/import round-trips for a design, collection and playlist, checksum rejection, unknown-field tolerance, newer-schema refusal, clipboard round-trip and blocked/empty clipboard errors, marketplace package validation against the real `marketplace/scripts/lib.mjs` validator, bad-file messages and the `.fsc` open handshake.
- No code signing. The installer is unsigned and SmartScreen still warns.
- No network request leaves the device for sharing; nothing is uploaded.
