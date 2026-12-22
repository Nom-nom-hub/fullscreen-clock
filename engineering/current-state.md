# Current state

Updated: 2026-12-22 (UTC), cycle 1.3.1

## Release and repository

- Latest published version: **v1.3.1**, built and signed by the Release workflow on a `windows-latest` runner (run on `main` commit `b0090ff`, completed successfully at 18:42 UTC).
- Release assets: `Fullscreen.Clock_1.3.1_x64-setup.exe`, its `.sig`, `Fullscreen.Clock_1.3.1_x64_en-US.msi`, its `.sig`, and `latest.json`.
- Checked after publish: `releases/latest/download/latest.json` → HTTP 200, version `1.3.1`; installer URL from `latest.json` → HTTP 206 to a range request; MSI URL → HTTP 200; release page → HTTP 200; `releases/latest` reports tag `v1.3.1`, not draft, not pre-release.
- Previous version: v1.3.0. The v1.3.0 installer did not contain the variant duration fixes; the v1.3.1 installer does.
- Public site: https://nom-nom-hub.github.io/fullscreen-clock/ (GitHub Pages, `gh-pages` branch), updated to version 1.3.1 with a "New in 1.3" section, 22 element types and marketplace copy. Pages build on `gh-pages` commit `86227fe` completed successfully.
- Browser checks ran in Chromium on a local production build (`npm run build`, `dist` served locally by `vite preview`), not on a hosted copy.

## Quality gates (last run this cycle)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 25 files, 267 tests pass |
| `npm run build` | pass |
| `node marketplace/scripts/validate.mjs --all` | 5 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |
| README top badge | GitHub Pages website badge |

## Changes in 1.3.1

- Presets tab crash fixed (PR #1 `462f9fe`, kept) — covered by `tests/regressions.test.ts`.
- Utilities → Weather settings navigation fixed (PR #2 `d80a7f3`, kept) — covered by `tests/regressions.test.ts`.
- Marketplace page wrapped in `.page`, the same scroll container as Library, Studio and Settings.
- Windows CSP `connect-src` now allows `https://raw.githubusercontent.com`, `https://api.github.com` and `https:` so catalog sync, install and third-party HTTPS sources work in the installed app. Documented in `docs/WINDOWS.md` and `docs/MARKETPLACE.md`; covered by `tests/regressions.test.ts`.
- Carried from the previous cycle: variant "Show for" fields, `design.baseDurationSec` and "Base duration", custom shader GLSL validation on save, marketplace duplicate-name and built-in-name rejection.
- `CHANGELOG.md` added; README and Pages landing site updated.

## Verified in a real browser this cycle (local production build, Chromium)

- Studio → Presets: 12 preset rows, no console or page error, applying a preset shows "Preset applied".
- Utilities → Weather settings: opens Settings with the Weather section active and the live weather controls visible.
- Marketplace: official catalog synced (5 items). Real mouse wheel input scrolled the `.page` container to its end at 1440×900 (range 218 px), 1366×700 (range 380 px) and 390×844 (range 1272 px); the Installed section was fully visible at the bottom in all three viewports.
- Backup recovery (next objective, done): Settings → Storage → "Back up now" created a backup ("Backup created · 1 design saved"). After replacing `fsc.state.v1` with broken JSON and reloading, the app opened with "Recovered from backup · The saved state was unreadable. The newest backup was restored.", restored the designs, and rewrote valid state. Screenshots `docs/screenshots/rel131-backup-*.jpg`.

## Open gaps

- Nothing was run on a Windows PC. The installed app was not opened here: Marketplace sync inside the desktop webview (the CSP fix), tray, shortcuts, native clock windows, restore at launch, sleep/resume, updater UI and installed-app screensaver remain unverified on Windows.
- Real microphone input for audio visualizers.
- The in-app updater flow as a user sees it on Windows.
