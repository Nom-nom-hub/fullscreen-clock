# Quality report

Cycle: 1.3.1, 2026-12-22 (UTC)
Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, local production build of the web app, GitHub release v1.3.1, GitHub Pages landing site.

## Fixed in 1.3.1

1. **Studio → Presets tab crash (React error #310).** Owner fix PR #1 kept: `useApp()` runs once at the top of `LeftPanel`. Regression test added.
2. **Utilities → Weather settings did nothing.** Owner fix PR #2 kept: `src/services/navigate.ts`, app shell listener, Settings initial section. Regression test added.
3. **Marketplace page did not scroll.** Content now sits in `.page` (`overflow-y: auto`), the same container as Library, Studio and Settings. Verified with real wheel input at 1440×900, 1366×700 and 390×844.
4. **Marketplace downloads failed in the installed Windows app.** CSP `connect-src` now allows the GitHub raw host, the GitHub API host and `https:`. Documented in `docs/WINDOWS.md` and `docs/MARKETPLACE.md`; CSP checked by a test.

Carried into this release from the previous cycle: variant "Show for" fields, `design.baseDurationSec` and "Base duration", custom shader GLSL validation on save, marketplace duplicate-name and built-in-name rejection, README website badge to the GitHub Pages site.

## Verified on a local production build (Chromium)

| Area | Result |
| --- | --- |
| Presets tab | Opens without console error; preset list renders; applying a preset updates the canvas. |
| Weather settings button | From Utilities, the button opens Settings with the Weather section selected. |
| Marketplace scroll | Wheel input scrolls; the Installed section is reachable at 1440×900, 1366×700 and 390×844. |
| Marketplace catalog | Sync downloads the official catalog; items render. |
| House rule | Repo-wide search for internal host names returns no matches; README top badge links to the GitHub Pages site. |

Checks: `tsc --noEmit` pass, `vitest run` 25 files / 267 tests pass, `npm run build` pass, marketplace validator pass (5 submissions), validator self-test pass.

## Verified on Windows

- Nothing was run on Windows in this cycle. The release is built by the GitHub Release workflow on a `windows-latest` runner (compile, sign, bundle, manifest). The installed app was not opened here.

## Not verified

- Marketplace sync and install inside the installed Windows desktop shell, and third-party HTTPS catalogs there. The CSP change is the cause fix, but the webview policy cannot be observed from a browser tab.
- Windows-only app behaviour: tray, shortcuts, native clock windows, restore at launch, sleep/resume, updater UI, installed-app screensaver.
- Real microphone input; backup recovery in a real browser (next task).

## Release 1.3.1

- Status: see `current-state.md` (updated after the Release workflow finished).
