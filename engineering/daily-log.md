# Daily log

## 2026-12-22 — cycle after 1.3.1 (marketplace design review + stacked canvas clicks)

All times UTC.

- Synced with remote `main` mid-cycle: it had moved to `f5ac185` (PR #4, hour cycle follows the app setting; design JSONs use `"hourCycle": "inherit"`, `src/presets/index.ts`, `tests/hour-cycle.test.ts`) and `041ca7f` (house-rule test fragment pattern). Took the remote `src/presets/index.ts` and `tests/hour-cycle.test.ts`; normalised all local design JSONs to `"hourCycle": "inherit"` so the remote fix is preserved under the local palette edits.
- Marketplace themed designs review (53-item catalog, 48 themed from PR #3 `d98b6b5`):
  - Local production build served by `vite preview`; Marketplace → Sync official catalog loaded 53 items; installed 12 designs across families. Viewed each in Clock Mode at 1600×900. Layout, legibility, canvas bounds, glow and shadow were acceptable on all.
  - Defect: in five families the four palettes (fern, lagoon, indigo, rose) had the same colour signature. `studio` and `oled` were identical in all four palettes; `retro`, `ambient` and `minimalist-white` differed only on one near-invisible element.
  - Fixed the palettes in 20 JSON files (`fc-{studio,oled,retro,ambient,minimalist-white}-{fern,lagoon,indigo,rose}.json`). Re-viewed via 2×2 contact sheets per family and Clock Mode screenshots.
  - Follow-up tweaks: Retro bottom line "OUTRUN · MMXXVI" → `rgba(22,10,54,0.82)` (was low contrast over the orange glow); Ambient halo opacity 0.2 → 0.34. Both re-checked in screenshots.
  - Grammar: "in a indigo" → "in an indigo" in 12 descriptions (7 indigo-only files plus 5 files already changed for palettes). Rebuilt `marketplace/catalog.json` (53 items).
  - No family was removed.
- Studio canvas stacked-element cycling:
  - Added `src/editor/stackPick.ts` (`pointInElement`, `elementsAtPoint` topmost-first, `nextStackElement` with wrap).
  - Reworked the pointer-down logic in `src/editor/Canvas.tsx`: Alt+click cycles immediately, topmost first; a second click on the same spot without movement cycles on pointer-up; a press-and-drag keeps moving the selected element; a plain click on a single element behaves as before. Shift+click and locked elements keep their behaviour.
  - Added `tests/stack-pick.test.ts` (7 tests: order, hidden elements, rotation, single element, wrap, non-member start, Canvas wiring). Documented in `docs/CREATIVE.md`.
  - Browser check on the local production build: opened Minimal Fern in Studio, added a Shape over the clock centre. Plain clicks selected Shape → Main clock → Shape; Alt+click cycled Main clock → Shape → Main clock; click then drag from the same spot moved the clock (left 510 → 750 logical px) and did not cycle; empty-canvas click cleared selection and the next click took the topmost element. Screenshot `docs/screenshots/studio-stack-altclick.jpg`. An early version cycled on pointer-down and moved the wrong element when a drag began on the selected element; the browser check caught this and the logic was moved to pointer-up.
- Checks: `tsc --noEmit` pass; 27 files / 278 tests pass; `npm run build` pass; validator 53 valid; catalog 53 items; validator self-test pass.
- README updated: Studio line, verification bullets, test count/badge 278, website badge kept. Engineering records updated.
- Not done this cycle: no version bump or release (the palette fixes and canvas change are in `main` ready for the next release); no Windows PC check.

## 2026-12-22 — cycle 1.3.1 (owner-reported defects + release)

All times UTC.

- Synced the workspace to remote `main`, which already held PR #1 (`462f9fe`, Presets tab hook order) and PR #2 (`d80a7f3`, `goToSettings` navigation). Kept both unchanged.
- Marketplace scroll: `src/marketplace/Marketplace.tsx` returned a fragment with `.page-head` and `.mkt-layout` as siblings under `.main`, so no element scrolled. Wrapped the content in `<div className="page">`, the same container Library, Studio and Settings use.
- Windows CSP: `src-tauri/tauri.conf.json` `connect-src` changed from `'self' ipc: http://ipc.localhost https://api.open-meteo.com` to also allow `https://raw.githubusercontent.com`, `https://api.github.com` and `https:`. Reason: the webview blocked the official catalog host and third-party HTTPS catalogs, so the installed app showed "Could not reach the server". The rest of the policy is unchanged. Added "Network access and CSP" to `docs/WINDOWS.md` and a note to `docs/MARKETPLACE.md`.
- Version bumped to 1.3.1 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Added `CHANGELOG.md`; README links it.
- Tests added: `tests/regressions.test.ts` (navigation handoff, app and Settings wiring, Presets hook order, Marketplace scroll container, CSP hosts and tight directives) and `tests/house-rules.test.ts` (repo-wide scan for internal host names; README points to the GitHub Pages site).
- House rule: rewrote engineering records and README wording so no internal host name appears; `docs/SITES.md` and `docs/UPDATES.md` on `main` were already clean.
- Checks: `tsc --noEmit` pass; 25 files / 267 tests pass; `npm run build` pass; marketplace validator and self-test pass.
- Browser checks on the local production build (`dist` served by `vite preview`, Chromium): Studio → Presets opened with 12 rows, no console error; applying Midnight showed "Preset applied"; Utilities → Weather opened Settings with Weather active; Marketplace synced (5 items) and scrolled with real mouse wheel input at 1440×900, 1366×700 and 390×844.
- Backup recovery check: manual backup created; corrupting saved state and reloading restored the newest backup with a visible toast. No defect found.
- Pushed to `main` (bootstrap commit `a52b089`), removed the temporary workflow (`b0090ff`), dispatched the Release workflow. It completed with success on the Windows runner at 18:42.
- Release v1.3.1 published with installer, MSI, signatures and `latest.json`. Verified: `latest.json` HTTP 200 (version 1.3.1), installer HTTP 206 on a range request, MSI HTTP 200, release page HTTP 200, tag marked latest, not draft, not pre-release.
- Pages landing site: updated on `gh-pages`, Pages build succeeded.
