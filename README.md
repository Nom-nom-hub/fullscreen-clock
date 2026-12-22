<div align="center">

# Fullscreen Clock

**Turn any screen into a fully customizable clock.**

[![Website](https://img.shields.io/badge/website-open%20in%20browser-E8A05A?style=flat-square&logo=githubpages&logoColor=white)](https://nom-nom-hub.github.io/fullscreen-clock/)
[![Latest release](https://img.shields.io/github/v/release/Nom-nom-hub/fullscreen-clock?style=flat-square&label=release&color=E8A05A)](https://github.com/Nom-nom-hub/fullscreen-clock/releases/latest)
[![Release build](https://img.shields.io/github/actions/workflow/status/Nom-nom-hub/fullscreen-clock/release.yml?style=flat-square&label=release%20build)](https://github.com/Nom-nom-hub/fullscreen-clock/actions/workflows/release.yml)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D6?style=flat-square&logo=windows11&logoColor=white)](#download)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![React 18](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tests](https://img.shields.io/badge/tests-299%20passing-3FA66B?style=flat-square)](#verification-status)

<img src="docs/screenshots/clock-dark.jpg" alt="Fullscreen Clock in Clock Mode, dark tone" width="100%" />

</div>

Fullscreen Clock is a local-first clock design app. It turns a screen into a fully customizable clock display. Three environments share one design system and one clock engine:

- **Clock Mode**: borderless fullscreen display, with optional cursor hiding, dimming and always-on-top (desktop).
- **Design Studio**: a real visual editor. Drag, resize, snap, align, distribute, layers, undo/redo, inspector, live preview on the same stage that Clock Mode uses. Alt+click, or a second click on the same spot, cycles through overlapping elements under the pointer.
- **Design Library**: 12 built-in art-directed presets, plus your own designs, search, favorites, collections, import/export and per-display assignment.

## Download

- **Windows installer**: [latest release](https://github.com/Nom-nom-hub/fullscreen-clock/releases/latest) (the `Fullscreen.Clock_<version>_x64-setup.exe` setup file or the `.msi`).
- **Source and releases**: <https://github.com/Nom-nom-hub/fullscreen-clock>.
- Installed Windows apps update themselves from inside the app (Settings → About → Check for updates).
- Release notes: [CHANGELOG.md](CHANGELOG.md).
- Publish a new version by raising the version number and running the Release workflow. See [docs/UPDATES.md](docs/UPDATES.md).

## Screenshots

| Clock Mode, dark tone | Clock Mode, light tone |
| --- | --- |
| ![Clock Mode, dark tone](docs/screenshots/clock-dark.jpg) | ![Clock Mode, light tone](docs/screenshots/clock-light.jpg) |
| **Design Studio** | **Design Library** |
| ![Design Studio](docs/screenshots/studio.jpg) | ![Design Library](docs/screenshots/library.jpg) |

Screenshots are from the live web build in Chromium: Clock Mode at 1600×900, Studio and Library at 1440×900.

## Creative expansion and marketplace (v1.3.0)

- **Timeline animation editor**: a Timeline panel in Studio edits keyframes for each element (X, Y, scale, rotation, opacity) over time, with playhead scrubbing, preview playback and loop. Timelines play in Clock Mode.
- **Custom shaders and effects**: WebGL shader backgrounds (aurora, plasma, waves, ripple, nebula), a validated custom GLSL editor and plugin shaders. Element post effects: chromatic, glitch, VHS, bloom and pixel.
- **SVG asset support**: a new SVG element renders sanitized vector markup. Scripts, event handlers, styles and external links are removed.
- **Advanced transitions**: new element animations (blur in, flip X, flip Y, wipe, reveal, spring, zoom, glitch) and transitions (crossfade, slide, zoom, blur, wipe, flip, glitch) for variant swaps and clock entry.
- **Design variants**: save the current canvas as a variant, then apply, update, rename or delete it. Enable "Rotate variants in clock" to cycle them with per-variant duration and transition.
- **Reusable components**: group the selected elements into a component from the Studio toolbar and insert it from the Elements tab. Plugin components appear in the same list.
- **Ambient display widgets**: moon phase, sun arc (with sunrise and sunset) and month calendar elements.
- **Audio-reactive visualizations**: bars, wave, ring and pulse driven by an opt-in microphone or a built-in demo signal.

### Decentralized marketplace

- The official repository holds the default marketplace in `marketplace/` (`catalog.json` plus `submissions/`).
- Developers submit designs, widgets, shaders and components as JSON files in a pull request under `marketplace/submissions/`.
- `.github/workflows/marketplace.yml` validates every changed submission on a pull request. When a change lands on `main`, it validates all submissions and rebuilds `marketplace/catalog.json`.
- The app's Marketplace page downloads the catalog for each source, keeps a cached copy for offline use, and installs items locally: designs go to the Library, plugin shaders become shader background choices, plugin components appear in the Elements tab.
- Third parties can publish their own compatible repository (same `marketplace/` layout, any HTTPS `catalog.json`) and add it in the app as `owner/repo` or a catalog URL.

See `docs/MARKETPLACE.md`, `docs/CREATIVE.md` and `marketplace/README.md`.

## Professional foundation (v1.2.0)

- **Automatic backups and recovery**: a full copy of designs, alarms, collections and settings is saved on a timer after changes (default every 15 minutes, newest 10 kept). Manual "Back up now". If saved data is unreadable, the newest readable backup is restored at start. Settings → Storage lists, restores and deletes backups.
- **Multiple independent clock windows**: open a separate clock window for any design on any display, with its own tone and always-on-top flag. Saved clock windows reopen at launch. Settings → Display lists open clock windows with Focus and Close.
- **Advanced monitor assignment**: per-display design, tone override (auto / dark / light), always-on-top and a reconcile toggle that drops assignments for missing displays and refreshes clock windows after sleep, resume or a display change.
- **Screensaver mode**: after an idle time the app shows either a slowly drifting clock (burn-in safe) or a blank black screen. Any key or mouse movement closes it by default. Works in the main window and in Windows clock windows.
- **Design version history**: Studio → History keeps previous versions of a design (on save and on demand), shows when they were saved, and restores or deletes them. Restoring a built-in preset creates a new editable design.
- **Performance monitoring**: optional overlay (Settings → Performance) with FPS, frame time, worst frame, slow frames, JS memory and DOM node count. Can also show on clock windows.
- **Better accessibility**: high contrast, larger text, underlined links and keyboard hints in Settings → Accessibility, plus a skip-to-content link, visible focus rings and reduced-motion support.
- **Robust sleep/resume handling**: a wall-clock jump detector (frontend) and a desktop watchdog thread emit a resume signal that restarts idle timers, resets performance counters and re-applies monitor placement and fullscreen on every clock window.

## What is in V1

- **Five clock types**: digital (12h/24h, seconds, milliseconds, blinking separator), analog (smooth or stepped hands, 3 hand sets, 3 tick styles, arabic/roman/none numerals, gradients, shadows), flip, binary (BCD, 6-bit, 5-bit rows), word clock (letter grid, plus phrase mode in EN, DE, ES, FR, IT, PT).
- **18 element types**: 5 clocks, date, timezone label, city label, UTC offset, world clock, progress (day/week/month/year/countdown), stopwatch, countdown, pomodoro, weather, text, divider, shape.
- **Versioned JSON schema (v1)**: validation, migration of legacy shapes, safe import and export. Imports only ever run `JSON.parse` plus schema sanitising; no code is evaluated and unsafe asset URLs (for example `javascript:` or non-image data URLs) are removed.
- **Backgrounds**: solid, gradient, image, video, six animated kinds, overlay, noise, vignette, scanlines.
- **Per-element styling**: typography, color/gradient text, box, border, shadow, glow, outline, blur, fill, rotation, opacity, entry/loop animations.
- **One time service**: a single loop aligned to real second boundaries, visibility-aware, with zoned time through `Intl` (DST-correct). Stopwatch, countdown and pomodoro use monotonic timers.
- **Utilities**: stopwatch with laps, countdown, pomodoro, alarms, weather (degrades to an offline label when no network).
- **Light and dark clocks**: the app has a dark and a light theme, and clocks follow it by default (“Clock theme: Match app”). You can also keep all clocks dark or all clocks light, and a button in the Clock Mode controls flips the tone for that session. Every design keeps its layout and accents in both tones: the engine inverts colour lightness, keeps hue and switches animated backgrounds to light bases. Image and video sources are never changed.
- **In-app updates (Windows app)**: the app checks GitHub Releases for a newer signed release when it starts, and on demand in Settings → About. It downloads, verifies and installs the update, then offers a restart. Releases are built and signed by the Release workflow on GitHub Actions.
- **Settings**: theme (dark or light), clock theme (match app, dark or light), environment, default design, time, appearance, performance, storage, importable fonts, shortcuts, weather, monitors, software updates.
- **Storage**: `localStorage` in the browser; the desktop shell stores the same state JSON plus designs/settings/alarms in SQLite. Built-in presets are cloned from code at boot and are never stored or overwritten.

## Architecture

| Layer | Path | Role |
| --- | --- | --- |
| Schema | `src/schema/` | Types, defaults, validation/sanitising, migration, import/export |
| Engine | `src/clock/` | Time zones, formatting, `TimeService`, stage scaling, backgrounds, element views, renderers |
| Elements | `src/elements/` | Field definitions for the inspector per element type |
| Services | `src/services/` | Timers, notifications, weather, monitor logic, Tauri bridge |
| Stores | `src/store/` | `appStore` (designs, settings, alarms, collections), `editorStore` (draft, history) |
| UI | `src/library`, `src/editor`, `src/utilities`, `src/settings`, `src/clock-mode`, `src/app` | Environments and app shell |
| Components | `src/components/` | Custom design-system controls, icons, error boundary |
| Presets | `src/presets/` | 12 built-in designs |
| Desktop shell | `src-tauri/` | Tauri 2 + Rust: SQLite, monitors, clock windows, global shortcuts, tray, startup, notifications, exports |
| Tests | `tests/` | Clock engine, schema, editor store, storage, desktop logic |

Styling uses CSS variables with dark-first tokens and a light theme; every control (buttons, toggles, sliders, selects, colour fields, gradient editor, timezone picker, durations, modals) is a custom component.

## Scripts

- `npm run dev`: Vite dev server.
- `npm run build`: typecheck and production build into `dist/`.
- `npm test`: Vitest suite (290 tests, plus the marketplace validator self-test through `node marketplace/scripts/selftest.mjs`).
- `npm run tauri build`: Windows installer (MSI + NSIS) from `src-tauri/` on a Windows machine with Rust and the Tauri CLI. The Release workflow runs the same build on every new version.

See `docs/WINDOWS.md` for the Windows shell, installer configuration and native behaviours. See `docs/UPDATES.md` for releases and in-app updates. See [CHANGELOG.md](CHANGELOG.md) for release notes.

## Verification status

Verified on this Linux cloud machine, in a real browser (Chromium), on a local production build (`npm run build`, then serve `dist`) at the viewports named below. Earlier rounds also used the dev server. No hosted web copy is used:

- Library, Studio, Utilities and Settings render without console or page errors, in dark and light theme.
- Studio interactions: add element, drag, resize, undo/redo, 12h switch, rename, save, save-as-new, persistence across reload, export download, import of a valid design and of a hostile file (unknown element type, invalid time zone, script strings, `javascript:` image URL). The hostile file is sanitised and never runs code.
- Clock Mode opens from Studio and from a direct clock URL, and Escape exits. Presets render correctly in Clock Mode.
- Light and dark clocks: in Chromium at 1440×900, with the app in light theme the dark presets render as light clocks and the light Studio preset renders dark in dark theme. Viewed in Clock Mode: light-tone Midnight, Retro, Terminal, OLED, Ambient, Futuristic and Analog Classic, and dark-tone Studio. Also viewed: the Studio editor canvas with light-tone Midnight, and the Clock Mode tone button switching Midnight between light and dark. Unit tests cover the colour transform for all 12 presets.
- Settings → Appearance shows the “Clock theme” control (Match app / Dark / Light); Settings → About shows the Software updates row and the web-build note in the browser.
- Professional foundation (v1.2.0): Settings → Storage ("Back up now" created a backup and listed it), Settings → Display (per-display design, tone, always-on-top and clock window controls), Library "Display…" dialog (display, tone, always-on-top, save as clock window), Studio → History ("Save version" created a manual version), the performance overlay (FPS, frame time, memory, DOM nodes) and the high-contrast attribute toggle were viewed in Chromium on the dev build. The screensaver overlay, real multi-window placement, sleep/resume and backup recovery were checked by unit tests, not on a Windows PC.
- Creative expansion and marketplace (v1.3.0), viewed in Chromium on the local build: Studio shows the Timeline panel, Variants section, new element categories (Ambient Widget, SVG Graphic, Audio Visualizer, Component) and the Components list; an Ambient Widget element was added to a design and rendered. The Marketplace page synced the official catalog (5 items), installed all four installable items (three designs and two plugins) and recorded them in local state; the installed designs appeared in the Library. Clock Mode rendered the installed Aurora Grid design with its WebGL shader background canvas, the Ambient Moon design with its moon-phase widget and a reusable component (3 nested elements), and Flip Noir with its sanitized SVG ornament.
- Creative tools round, viewed in Chromium on the local production build: Timeline with two tracks (X and Rotation) moved `minimal-clock` in Preview (left 510 → 552 → 785 px, rotation 0° → 28°) and in Clock Mode (left 558 → 828 → 909 px). Effect presets chromatic, glitch, VHS, bloom and pixel each set `data-fx` and computed filter/text-shadow on a text element, and none clears.
- Variant rotation on the deployed site, with per-variant durations 3 s / 5 s / 3 s, base duration 4 s, Glitch transition 900 ms: Clock Mode cycled base → Variant 1 → Variant 2 → Variant 3 → base with the configured holds (≈4 s, 3 s, 5 s, 3 s) and `fsc-tr-glitch` on every swap. Two defects were found and fixed first: no UI control for variant duration, and a hard-coded 60 s base duration (now `design.baseDurationSec`, 3..86400 s).
- Custom shader editor: valid GLSL applied ("Shader saved"); invalid GLSL (a `for` loop) showed the validation alert, kept the draft and left the preview running; a second valid shader cleared the error. Saving a design now re-validates custom GLSL with `sanitizeShaderGlsl`.
- Audio visualizers: Bars, Wave, Ring and Pulse each drew a canvas with changing pixels from the demo signal. The microphone button showed the "Microphone unavailable · using demo signal" fallback in headless Chromium; real microphone input stays unverified.
- Components: Shift+click selected two elements, the Component toolbar button saved "Test Lockup" (`cmp-…`), it appeared under Elements → Components, and Insert added a component element with 2 nested children. Screenshots from this round are in `docs/screenshots/creative-*.png` and `creative-*.jpg`.
- Marketplace anti-bloat: the validator rejects duplicate display names (normalised, so case and punctuation do not hide a copy) and design names that reuse a built-in preset name. `npm test` now runs the validator over the real submissions and the validator self-test.
- Release 1.3.1 fixes, viewed in Chromium on the local production build: Studio → Presets opens with 12 preset rows and no console or page error, and applying a preset shows "Preset applied" (`docs/screenshots/rel131-presets.jpg`). Utilities → "Weather settings" opens Settings with the Weather section active and the live weather controls shown (`rel131-weather.jpg`). Marketplace scrolls with real mouse wheel input at 1440×900 (scroll range 218 px), 1366×700 (380 px) and 390×844 (1272 px), and the Installed section is fully visible at the bottom in all three viewports (`rel131-marketplace-*.jpg`). The official catalog synced (5 items) on the same build. The Windows webview CSP change cannot be checked in a browser tab; it is covered by `tests/regressions.test.ts` and documented in `docs/WINDOWS.md`.
- Backup recovery, viewed in Chromium on the local production build: Settings → Storage → "Back up now" showed "Backup created · 1 design saved" and stored a manual backup. After the saved state was replaced with broken JSON and the page reloaded, the app opened with the toast "Recovered from backup · The saved state was unreadable. The newest backup was restored.", the designs (including the new "Recovery Probe Custom") were back, and the stored state was rewritten as valid JSON (`docs/screenshots/rel131-backup-recovery.jpg`).
- Marketplace themed designs (53 items), viewed in Chromium on the local production build at 1600×900 in Clock Mode: the official catalog synced (53 items) and 12 themed designs were installed across families (Minimal Fern, Midnight Lagoon, Studio Indigo, Luxury Rose, Retro Fern, Flip Studio Lagoon, Analog Classic Indigo, Ambient Rose, Terminal Fern, Futuristic Lagoon, OLED Indigo, Minimalist White Indigo). Clock and date sat inside the canvas and text was legible on all viewed designs. Defect found: in five families (studio, oled, retro, ambient, minimalist-white) the four palettes fern, lagoon, indigo and rose produced the same colours. The palettes were corrected in the 20 submission JSONs; Retro's bottom line got dark ink for contrast and Ambient's halo got a higher opacity. The redesigned variants were re-viewed in Contact sheets and Clock Mode. Screenshots: `docs/screenshots/mkt-fc-*.jpg` (17 designs, including fixed variants Studio Rose, OLED Fern, Retro Indigo, Ambient Fern, Minimalist White Rose).
- Studio stacked elements, viewed in Chromium on the local production build: a Shape element was added over the Minimal Fern clock at the same centre. Plain clicks at that point selected Shape → Main clock → Shape; Alt+click cycled Main clock → Shape → Main clock; a click followed by a drag from the same spot moved the selected clock (left 510 → 750 logical px) and did not cycle. A plain click away from the stack cleared the selection, and the next click selected the topmost element again. Screenshot: `docs/screenshots/studio-stack-altclick.jpg`.
- Release 1.3.6, checked on the live hosts and a local production build: the tag `v1.3.6` exists (commit `bc07580`) and Release workflow run `51175023898` on `windows-latest` completed with success. The workflow ran `cargo test` (3 Rust tests passed) and `npm test` (vitest: 30 files, 299 tests passed, including the 4-test `tests/merged-code-guard.test.ts`) before the build. `releases/latest` reports `v1.3.6`, not draft and not pre-release; `latest.json` reports version 1.3.6; the installer URL answers HTTP 206 to a range request and the MSI HTTP 200. Colour popover checked in Chromium (local production build): at 1600×900, 1366×700 and 390×844 the portalled `.colorfield-pop` stayed inside the viewport for both the Background colour and an element colour (Minute colour) near the right edge and bottom; near the bottom it flipped above the button at every size (for example 1600×900: button top 831.6, popover bottom 825.9; 390×844: button top 775.6, popover bottom 769.9); at a short 1366×160 window it stayed inside (top 8, bottom 152), `overflow-y: auto` gave a scroll bar (scrollHeight 172, clientHeight 142) and `scrollTop` moved to 30. Screenshots `docs/screenshots/rel136-popover-1600x900.jpg`, `rel136-popover-bg-1366x700.jpg`, `rel136-popover-1366x700.jpg`, `rel136-popover-bg-390x844.jpg`, `rel136-popover-390x844.jpg`, `rel136-popover-short-1366x160.jpg`. Marketplace tabs checked at 1600×900: tab labels started `Designs (51)`, `Plugins (2)`, `Installed (0)`; Designs showed 51 cards with 51 Design badges and 0 Plugin badges, search “Aurora” gave 5 design cards, source filter had All sources and Official Fullscreen Clock; Plugins showed 2 cards with 2 Plugin badges and 0 Design badges, search “Neon” gave 1 card (Neon Shaders); Installed showed the installed section with no cards, search or source filter; installing Aurora Grid from Designs raised the tab to `Installed (1)` and the Installed tab showed one row. Screenshots `docs/screenshots/rel136-marketplace-designs.jpg`, `rel136-marketplace-plugins.jpg`, `rel136-marketplace-installed-empty.jpg`, `rel136-marketplace-installed.jpg`. The landing site shows “New in 1.3.6” and version 1.3.6.
- Release 1.3.5, checked on the live hosts and a local production build: the tag `v1.3.5` exists (commit `e314f34`) and Release workflow run `51166543591` on `windows-latest` completed with success; the `Run Rust tests` step passed before the build. `releases/latest` reports `v1.3.5`, not draft and not pre-release; `latest.json` reports version 1.3.5; the installer URL answers HTTP 206 to a range request and the MSI HTTP 200. Duplicate cleanup was checked in the browser (local production build, Chromium, 1600×900) with a synthetic old state: two identical copies of a marketplace design (`Aurora Bokeh`, id `design-market-a`, and `Aurora Bokeh 2`, id `design-market-b`), a marketplace install record pointing at the first copy, and a favorite, collection entry, default design and monitor assignment on the duplicate. After reload the Library showed one `Aurora Bokeh` card (Favorites filter: 1 card, favorite star active, no "Aurora Bokeh 2"), and the saved state had one design (`design-market-a`), favorites `["design-market-a"]`, monitor assignment `{ "0": "design-market-a" }`, default design `design-market-a`, collection `["design-market-a"]` and install record `["design-market-a"]`. Screenshot `docs/screenshots/rel135-dedupe-library.jpg`. The new guard test `tests/merged-code-guard.test.ts` fails when `src/services/dedupe.ts` is removed and passes when it is restored. The landing site shows "New in 1.3.5" and version 1.3.5.
- Release 1.3.4, checked on the live hosts and a local production build: the tag `v1.3.4` exists (commit `fc48bd1`) and Release workflow run `51163032556` on `windows-latest` completed with success. The workflow ran `cargo test` before the build: 3 Rust tests passed, including `whole_state_keeps_marketplace_and_other_extras`, `migration_adds_state_extra_to_an_existing_v1_database` and `migration_from_1_3_3_database_keeps_marketplace_record_across_restart` (the last one builds the full 1.3.3 schema at `user_version = 1`, opens it, saves a state with a marketplace install record, closes, reopens and loads it back). `releases/latest` reports `v1.3.4`, not draft and not pre-release; `latest.json` reports version 1.3.4; the installer URL answers HTTP 206 to a range request and the MSI HTTP 200. In the browser (local production build, Chromium): Library → Present → Edit in Studio leaves fullscreen and lands in Design Studio with the same design (Minimal, name field and active nav checked); Studio → Go fullscreen → Edit in Studio also lands in Design Studio, not back in Library. Screenshots `docs/screenshots/rel134-edit-from-library.jpg`, `docs/screenshots/rel134-edit-from-studio.jpg`. The landing site shows "New in 1.3.4" and version 1.3.4.
- Release 1.3.3, checked on the live catalog and a local production build: the tag `v1.3.3` exists (commit `3a2da4e`) and Release workflow run `51159364921` on `windows-latest` completed with success. `releases/latest` reports `v1.3.3`, not draft and not pre-release; `latest.json` reports version 1.3.3; the installer URL in it answers HTTP 206 to a range request and the MSI answers HTTP 200. In a local production build the live catalog synced (53 items) and seven designs were installed from it: Minimal Fern (digital), Flip Studio Fern, Futuristic Lagoon (world rows), Analog Classic Fern, Terminal Fern (binary), Ambient Fern (word phrase) and OLED Fern (letter grid). Clock Mode was checked at 1600×900 and 1366×700 with Settings → Time → Hour cycle set to 12h and to 24h: in 12h Digital, Flip, World rows, Binary and Sun arc showed AM/PM and the Analog indicator (Auto) showed "PM"; the Word phrase showed an AM/PM chip and the letter grid lit only the real half-day's letters. In 24h no clock showed AM/PM; Flip kept its digits-only layout, the letter grid fell back to the 24-hour phrase ("It is ten past fifteen"), English 24-hour words drop "o'clock" ("It is fourteen oh five", "It is twenty one hundred"), and the Analog indicator was hidden on Auto while a custom design showed all three states (Auto: visible in 12h, hidden in 24h; On: visible in both; Off: never). The Sun arc widget showed `5:55 AM` / `6:02 PM` in 12h and `05:55` / `18:02` in 24h. No element overflowed the viewport at either size. Screenshots: `docs/screenshots/rel133-*.jpg` (40 files). The landing site shows "New in 1.3.3" and version 1.3.3. The owner decisions from 1.3.3 (24-hour word wording, the phrase fallback for the letter grid, and the analog Auto / On / Off setting) are recorded in `docs/WINDOWS.md` and `CHANGELOG.md`.
- 12-hour mode in every clock renderer, viewed in Chromium on the local production build at 1600×900 and 1366×700 with Settings → Time → Hour cycle set to 12h and to 24h: Digital (Minimal at both sizes; Midnight and Terminal at 1600) showed AM/PM in 12h and none in 24h; Flip (Flip Studio) gained a split-flap AM/PM card in 12h and kept the old digits-only layout in 24h; World Clock rows (Futuristic: Tokyo, New York) showed small AM/PM labels in 12h and none in 24h, with dates free of time; Binary (Terminal, plus unit tests for BCD / Binary 5 / Binary 6) encoded 1–12 hours and showed an AM/PM label in 12h only; Word Clock phrase (Ambient) added an AM/PM chip in 12h; the English letter grid (OLED) lit only the correct PM letters in 12h and fell back to the 24-hour phrase without a period in 24h; Analog Classic stayed a 12-hour dial, and the new optional "Show AM / PM indicator" drew a small AM/PM label under the pivot when turned on; the Sun arc widget showed `5:55 AM` / `6:02 PM` in 12h and `05:55` / `18:02` in 24h. No renderer showed an AM/PM cue in 24h and no element overflowed the viewport at either size. Screenshots: `docs/screenshots/hourcycle-*.jpg` (35 files). The static "24H" preset labels in Midnight and Terminal (and their 8 marketplace files) were replaced with cycle-neutral text.
- Release 1.3.2, checked on the live hosts and a local production build: the tag `v1.3.2` exists and the Release workflow (Windows runner) completed with success and published the installer, MSI, `.sig` files and `latest.json`. `releases/latest` reports `v1.3.2`, not draft and not pre-release; `latest.json` reports version 1.3.2; the installer URL answers HTTP 206 to a range request, the MSI HTTP 200. The live catalog (`marketplace/catalog.json`) has 53 items including 51 designs; all 51 raw submission JSONs were fetched from the live host and match the fixed files; each of studio, oled, retro, ambient and minimalist-white has 4 different palettes of 4; all 45 `hourCycle` values in the live designs are `"inherit"`. In a local production build the live catalog synced (53 items) and Studio Rose and OLED Fern were installed from it; Clock Mode at 1600×900 showed the corrected colours (`docs/screenshots/rel132-studio-rose.jpg`, `rel132-oled-fern.jpg`). The landing site shows the "New in 1.3.2" section and version 1.3.2. The `docs/WINDOWS.md` note "Hour cycle and older designs" explains the per-element App setting.
- `tsc --noEmit` passes; `npm run build` passes; 299 automated tests in 30 files pass; the production build serves the app, a direct clock URL and SPA fallback paths.

Checked by the GitHub Release workflow on a Windows runner:

- `src-tauri/` compiles on Windows (Rust stable), and the build produces the NSIS setup file, the MSI, their `.sig` files and `latest.json`. The v1.3.6 release is published with these assets (installer 2,754,197 bytes, MSI 3,596,288 bytes), after `cargo test` and `npm test` passed in the workflow. `releases/latest/download/latest.json` answers with HTTP 302 to the asset and names version 1.3.6; the installer URL in it answers with HTTP 206 to a range request, and the MSI and release page answer with HTTP 200. The release is marked latest (not draft, not pre-release).

Not verifiable here (needs a real Windows PC): The 1.3.4 desktop fixes (database migration on a real 1.3.3 install, `open_in_studio` across real clock windows, restart and update persistence) are covered by Rust tests and the browser path, but not by an installed app run. The 1.3.5 duplicate cleanup is covered by unit tests and the browser check on a synthetic old state, but not by an installed app updating a real older library. The 1.3.6 colour popover and Marketplace tabs are covered by unit tests and the browser checks above, but not by an installed app or a real touch screen.

- Running the installed Windows app: tray icon and menu, global shortcuts, launch at sign-in, native notifications and system monitor enumeration.
- Independent clock windows, saved clock window restore at launch, backup files in the app data folder, the sleep/resume watchdog thread and installed-app screensaver behaviour.
- Real multi-display layout and window placement across mixed DPI and unplugged displays. The placement rules are unit-tested in `tests/desktop.test.ts` and mirrored in Rust.
- The in-app updater as a user sees it: check, download, signature check, install and restart inside the running Windows app. The GitHub check, download, install and restart code paths in the app cannot run in a browser.

In the browser, displays 2 and 3 are clearly labelled virtual preview slots; the browser cannot place windows on separate physical monitors.
