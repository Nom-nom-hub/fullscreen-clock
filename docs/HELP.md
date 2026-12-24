# Find it fast (1.14.0)

Fullscreen Clock 1.14.0 adds a command palette, a searchable shortcuts sheet and a short in-app help screen. You can reach any design, page or action without reading a manual, and you can see what every key does without leaving the app.

## Keyboard access

| Key | What it does |
| --- | --- |
| `Ctrl+K` | Open the command palette. Works on every page and even while typing in a text field. Press again or press Esc to close. |
| `↑` / `↓` | Move the highlight in the palette. |
| `Enter` | Run the highlighted row. |
| `Esc` | Close the palette, shortcuts sheet, help screen or any dialog, and put focus back where it was. |
| `?` | Open the shortcuts sheet. Does nothing while you are typing in a text field. |
| `F1` | Open in-app help. Does nothing while you are typing in a text field. |
| `/` | In the Library, focus the design search box. |

The top bar shows the search hint (**Search designs, pages and actions…** with `Ctrl K`), plus **Shortcuts** and **Help** buttons.

## Command palette

The palette searches three groups:

- **Designs**: every saved design and built-in preset. Choosing one opens it in Design Studio.
- **Pages**: Library, Design Studio, Utilities, Marketplace and Settings. The page you are on is left out.
- **Actions**: Enter clock mode, New design, Save design (only when the open design has unsaved changes), Duplicate design, Export designs, Import designs, Back up now, Restore from a backup, every Settings section, Keyboard shortcuts and In-app help.

Actions follow the current context. Save appears only in Studio after an edit. Studio-only actions stay hidden on other pages. A row shows its keyboard shortcut when it has one. Recent rows come first when the box is empty. The palette traps Tab inside its panel and returns focus to the control that opened it when it closes.

The palette never opens over another open dialog. `Ctrl+K` still works while typing; `?`, `F1` and `/` stay quiet in text fields.

## Shortcuts sheet

Press `?`, choose **Keyboard shortcuts** in the palette, or use **Settings → Shortcuts → Open full shortcuts sheet**. Rows are grouped by area:

- **Studio**: save, save as new, undo, redo, element edit and zoom keys.
- **Clock Mode**: Esc to exit, any key to dismiss a screensaver or wake hidden controls.
- **Library**: `/` to focus design search.
- **General**: command palette, shortcuts sheet, help and the three global Windows shortcuts.

Type a key (`Ctrl+Z`, `Escape`, `F1`) or an action name (`undo`, `backup`) to filter. Saved overrides from **Settings → Shortcuts** replace the default accelerator in the sheet.

## Area guide

### Library

Every design you can use is here: the built-in presets plus designs you save, import or install. Open a design in Design Studio, present it full screen, or group designs into collections and playlists. Sharing and import are covered in [SHARING.md](SHARING.md).

### Design Studio

The visual editor for one design. Add and arrange clock elements, text, shapes and widgets, then set layouts, animations and variants. Built-in presets are never overwritten; saving one makes your own copy. See [CREATIVE.md](CREATIVE.md) and [LAYOUT.md](LAYOUT.md).

### Clock Mode

The fullscreen clock. It shows the design or playlist for the display, hides the cursor and app chrome, and exits with Escape. The screensaver uses the same screen on an idle timer. See [ALWAYS-ON.md](ALWAYS-ON.md).

### Displays

**Settings → Display** controls what each monitor shows. Assign a design or playlist to each display, set day and night schedules, and choose how the app handles a display that comes or goes. See [DISPLAYS.md](DISPLAYS.md).

### Utilities

Timers, stopwatches, countdowns, Pomodoro sessions and alarms. They keep running while the app is open and notify you when time is up.

### Marketplace

Browse and install community designs, components, shaders and plugins. Every package is checked before install, and installed designs appear in your Library. See [MARKETPLACE.md](MARKETPLACE.md).

### Settings

Preferences for startup, time, appearance, screensaver, always-on care, storage, keyboard shortcuts, weather and updates. Changes save automatically on this device. See [UPDATES.md](UPDATES.md) and [BACKUPS.md](BACKUPS.md).

## Reduced motion

When **Reduce motion** is on in Settings, or when Windows asks for reduced motion, the palette and sheets open with no animation. Their links, rows and buttons still show hover, focus and disabled states.

## What still needs a real Windows PC

The browser build and the Linux test machine cannot prove the desktop shell details. See the 1.14.0 section in [WINDOWS.md](WINDOWS.md) for the checklist.
