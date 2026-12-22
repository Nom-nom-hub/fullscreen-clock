# Current state

Updated: 2026-12-22 (UTC), cycle after 1.3.1 (marketplace design review + stacked canvas clicks)

## Release and repository

- Latest published version: **v1.3.1** (Release workflow on `windows-latest`, run on `main` commit `b0090ff`, completed at 18:42 UTC). No release was made in this cycle.
- Release assets: `Fullscreen.Clock_1.3.1_x64-setup.exe`, its `.sig`, `Fullscreen.Clock_1.3.1_x64_en-US.msi`, its `.sig`, and `latest.json`.
- Public site: https://nom-nom-hub.github.io/fullscreen-clock/ (GitHub Pages, `gh-pages` branch), version 1.3.1.
- `main` moved during this cycle: PR #4 (`f5ac185`, hour cycle follows the app setting: `src/presets/index.ts`, `tests/hour-cycle.test.ts`, design JSONs use `"hourCycle": "inherit"`) and `041ca7f` (house-rule test builds the scanned host pattern from fragments). Both were merged into this cycle's work; all 51 design JSONs here keep `hourCycle: "inherit"`.
- Browser checks ran in Chromium on a local production build (`npm run build`, `dist` served locally by `vite preview`), not on a hosted copy.

## Quality gates (last run this cycle)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 27 files, 278 tests pass |
| `npm run build` | pass |
| `node marketplace/scripts/validate.mjs --all` | 53 submissions valid |
| `node marketplace/scripts/build-catalog.mjs` | 53 items |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |
| README top badge | GitHub Pages website badge kept; tests badge 278 |

## Changes in this cycle

- Marketplace themed designs, palette defect fixed in 20 submission JSONs (5 families × 4 palettes: studio, oled, retro, ambient, minimalist-white). Each family had identical colour signatures in all four palettes (studio and oled fully identical; retro, ambient and minimalist-white different only on one near-invisible element). The palettes now use distinct, legible colours per palette.
- Retro (all 4): bottom line "OUTRUN · MMXXVI" changed to dark ink `rgba(22,10,54,0.82)` for contrast on the orange glow.
- Ambient (all 4): halo element opacity raised from 0.2 to 0.34 so the light reads.
- Grammar: "in a indigo …" corrected to "in an indigo …" in 12 submission descriptions (7 of them indigo-only files).
- `marketplace/catalog.json` rebuilt (53 items) to carry the corrected descriptions.
- Studio canvas: Alt+click and repeat click (second click on the same spot without movement) cycle through overlapping elements under the pointer, topmost first with wrap. New `src/editor/stackPick.ts` (`pointInElement`, `elementsAtPoint`, `nextStackElement`), wired in `src/editor/Canvas.tsx`. A press-and-drag on an already selected element moves it and does not cycle. Plain click on a single element is unchanged. New `tests/stack-pick.test.ts` (7 tests). Documented in `docs/CREATIVE.md`.
- README: Studio feature line, verification bullets for the marketplace review and stacked clicks, test count 278.
- No family was removed. No version bump, no release this cycle.

## Verified in a real browser this cycle (local production build, Chromium)

- Marketplace → Sync official catalog: 53 items loaded. Installed 12 themed designs across families: Minimal Fern, Midnight Lagoon, Studio Indigo, Luxury Rose, Retro Fern, Flip Studio Lagoon, Analog Classic Indigo, Ambient Rose, Terminal Fern, Futuristic Lagoon, OLED Indigo, Minimalist White Indigo.
- Clock Mode at 1600×900 for 17 designs: clock and date inside the canvas, text legible on all viewed designs; contact sheets for the five fixed families confirmed the four palettes now look distinct. Screenshots `docs/screenshots/mkt-fc-*.jpg` (12 installed plus fixed variants Studio Rose, OLED Fern, Retro Indigo, Ambient Fern, Minimalist White Rose). The verification build had the corrected designs injected into local `fsc.state.v1` because catalog sync on the local build points at the GitHub raw catalog, which is not updated until this change is pushed.
- Studio stacked elements (Minimal Fern + a Shape added at the same centre): plain clicks selected Shape → Main clock → Shape; Alt+click cycled Main clock → Shape → Main clock; a click then drag from the same spot moved the selected clock (left 510 → 750 logical px) without cycling; click on empty canvas cleared the selection and the next click picked the topmost element again. Screenshot `docs/screenshots/studio-stack-altclick.jpg`.

## Open gaps

- Nothing was run on a Windows PC. The installed app was not opened here: Marketplace sync inside the desktop webview (CSP fix), tray, shortcuts, native clock windows, restore at launch, sleep/resume, updater UI and installed-app screensaver remain unverified on Windows.
- The palette fixes were viewed with designs injected into local state, not by syncing the updated catalog from the live host (the catalog change is pushed with this cycle).
- Real microphone input for audio visualizers.
- Studio → History restore is still unit-tested only.
