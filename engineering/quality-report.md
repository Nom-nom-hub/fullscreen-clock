# Quality report

Cycle: 1.3.1, 2026-12-22 (UTC)
Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, local production build of the web app (Chromium), GitHub release v1.3.1, GitHub Pages landing site.

## Fixed in 1.3.1

1. **Studio → Presets tab crash (React error #310).** Owner fix PR #1 kept: `useApp()` runs once at the top of `LeftPanel`. Regression test added.
2. **Utilities → Weather settings did nothing.** Owner fix PR #2 kept: `src/services/navigate.ts`, app shell listener, Settings opens the requested section. Regression test added.
3. **Marketplace page did not scroll.** Content now sits in `.page` (`overflow-y: auto`), the same container as Library, Studio and Settings. Verified with real wheel input at 1440×900, 1366×700 and 390×844.
4. **Marketplace downloads failed in the installed Windows app.** CSP `connect-src` now allows the GitHub raw host, the GitHub API host and `https:`. Documented in `docs/WINDOWS.md` and `docs/MARKETPLACE.md`; CSP checked by a test.

## Verified on a local production build (Chromium)

| Area | Result |
| --- | --- |
| Presets tab | Opens without console or page error; 12 preset rows render; applying one shows "Preset applied". |
| Weather settings button | From Utilities, the button opens Settings with the Weather section active; live weather controls show. |
| Marketplace scroll | Wheel input scrolls; Installed section fully reachable at 1440×900, 1366×700 and 390×844. |
| Marketplace catalog | Official catalog synced (5 items). |
| Backup recovery | Manual backup created; after corrupting saved state and reloading, the newest backup restored with a visible toast and valid state was rewritten. |
| House rule | Repo-wide search for internal host names returns no matches; README top badge and the only referenced site are the GitHub Pages address. |

Checks: `tsc --noEmit` pass, `vitest run` 25 files / 267 tests pass, `npm run build` pass, marketplace validator pass (5 submissions), validator self-test pass.

## Windows status

- The Release workflow (Windows runner) compiled the Rust shell, built the NSIS installer and MSI, signed them, wrote `latest.json` and published release v1.3.1. That run completed with success.
- No Windows PC was available here, so the installed app was not opened. The desktop Marketplace sync and third-party catalog (the CSP fix), tray, shortcuts, native clock windows, restore at launch, sleep/resume, updater UI and installed-app screensaver are **not verified** on Windows. The next Windows PC check should start with Marketplace sync, an item install and a third-party catalog.

## Not verified

- Windows-only behaviour listed above.
- Real microphone input for audio visualizers.

## Release 1.3.1 status

- **Published.** Tag `v1.3.1`, marked latest, not draft, not pre-release.
- `latest.json` HTTP 200 with version `1.3.1`; installer URL HTTP 206 on a range request; MSI HTTP 200; release page HTTP 200.
- Pages landing site updated and live: version 1.3.1, "New in 1.3" section, 22 element types, changelog link.
