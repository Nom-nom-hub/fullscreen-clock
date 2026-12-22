# Quality report

Cycle: after 1.3.1, 2026-12-22 (UTC)
Scope: repository `Nom-nom-hub/fullscreen-clock` `main` (at PR #4 `f5ac185` plus this cycle's changes), local production build of the web app (Chromium).

## Marketplace themed designs (53 items)

| Area | Result |
| --- | --- |
| Catalog sync on local build | Official catalog synced, 53 items. |
| Installed spread | 12 designs installed: Minimal Fern, Midnight Lagoon, Studio Indigo, Luxury Rose, Retro Fern, Flip Studio Lagoon, Analog Classic Indigo, Ambient Rose, Terminal Fern, Futuristic Lagoon, OLED Indigo, Minimalist White Indigo. |
| Clock Mode 1600×900 | Clock and date inside the canvas; text legible; glow and shadow read well on every viewed design. No family was removed. |
| Palettes | **Failed** in five families: studio, oled, retro, ambient, minimalist-white had the same colours in all four palettes (fern, lagoon, indigo, rose). **Fixed** in 20 submission JSONs; contact sheets for each family confirm four distinct palettes now. Screenshots `docs/screenshots/mkt-fc-*.jpg` (17 designs, including fixed variants). |
| Contrast and glow tweaks | Retro bottom line changed to dark ink for contrast over the orange glow; Ambient halo opacity 0.2 → 0.34. Re-viewed. |
| Grammar | "in a indigo" → "in an indigo" in 12 descriptions. |
| Catalog and validator | Catalog rebuilt, 53 items; validator 53 valid; self-test pass. |

## Studio stacked-element click cycling

| Area | Result |
| --- | --- |
| Alt+click | Cycles through overlapping elements under the pointer, topmost first, wraps. Verified in Chromium: Main clock → Shape → Main clock on a shape placed over the Minimal Fern clock. |
| Repeat click | Second click on the same spot without movement steps down the stack and wraps (Shape → Main clock → Shape; then Main clock → Shape again with 2 elements). |
| Drag | Press and drag on the selected element moves it and does not cycle (clock left 510 → 750 logical px). An early pointer-down cycle variant moved the wrong element; found in the browser check and fixed by cycling on pointer-up. |
| Plain click on a single element | Unchanged: selects the element and starts drag as before; toggling selected state is identical to the previous logic. |
| Selection reset | Click on empty canvas clears selection; next click selects the topmost element. |
| Tests | `tests/stack-pick.test.ts`, 7 tests: order, hidden elements, rotation, single element, wrap, start from non-member, Canvas wiring. |
| Screenshot | `docs/screenshots/studio-stack-altclick.jpg`. |

Checks: `tsc --noEmit` pass, `vitest run` 27 files / 278 tests pass, `npm run build` pass, marketplace validator pass (53 submissions), catalog build 53 items, validator self-test pass, repo-wide search for internal host names clean, README website badge present.

## Not verified

- Nothing was run on a Windows PC. The installed 1.3.1 app was not opened: Marketplace sync in the desktop webview (CSP fix), tray, shortcuts, native clock windows, restore at launch, sleep/resume, updater UI and installed-app screensaver remain unverified on Windows.
- Palette fixes were verified with the corrected designs injected into local state; the pushed catalog still needs one sync on a host (or the installed app) to confirm the same result end to end.
- Real microphone input for audio visualizers.
- Studio → History restore in a browser (unit-tested only).

## Release status

- Latest published release remains v1.3.1 (no release in this cycle). The marketplace palette fixes, the canvas cycling change and the remote PR #4 hour-cycle change are on `main` and wait for the next release.
