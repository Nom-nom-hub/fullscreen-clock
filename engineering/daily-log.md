# Daily log

## 2026-12-22 — cycle 1.3.1 (owner-reported defects + release)

All times UTC.

- Synced the workspace to remote `main`, which already held PR #1 (`462f9fe`, Presets tab hook order) and PR #2 (`d80a7f3`, `goToSettings` navigation). Kept both unchanged.
- Marketplace scroll: `src/marketplace/Marketplace.tsx` returned a fragment with `.page-head` and `.mkt-layout` as siblings under `.main`, so no element scrolled. Wrapped the content in `<div className="page">`, the same container Library, Studio and Settings use.
- Windows CSP: `src-tauri/tauri.conf.json` `connect-src` changed from `'self' ipc: http://ipc.localhost https://api.open-meteo.com` to also allow `https://raw.githubusercontent.com`, `https://api.github.com` and `https:`. Reason: the webview blocked the official catalog host and third-party HTTPS catalogs, so the installed app showed "Could not reach the server". The rest of the policy is unchanged. Added "Network access and CSP" to `docs/WINDOWS.md` and a note to `docs/MARKETPLACE.md`.
- Version bumped to 1.3.1 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Added `CHANGELOG.md`; README links it.
- Tests added: `tests/regressions.test.ts` (navigation handoff, app and Settings wiring, Presets hook order, Marketplace scroll container, CSP hosts and tight directives) and `tests/house-rules.test.ts` (repo-wide scan for internal host names; README points to the GitHub Pages site).
- House rule: rewrote engineering records and README wording so no internal host name appears; `docs/SITES.md` and `docs/UPDATES.md` on `main` were already clean.
- Checks: `tsc --noEmit` pass; 25 files / 267 tests pass; `npm run build` pass; marketplace validator and self-test pass.
- Browser checks on the local production build (`dist` served by `vite preview`, Chromium):
  - Studio → Presets opened with 12 rows, no console error; applying Midnight showed "Preset applied".
  - Switching from the dirty Studio draft showed the "Save changes before leaving?" dialog; Discard led to Utilities. Utilities → Weather settings opened Settings with Weather active and the live weather controls visible.
  - Marketplace synced the official catalog (5 items) and scrolled with real mouse wheel input to the end at 1440×900 (range 218 px), 1366×700 (range 380 px) and 390×844 (range 1272 px); the Installed section was fully visible at the bottom each time.
- Backup recovery check (next objective): Settings → Storage → "Back up now" created a manual backup ("Backup created · 1 design saved"). Replaced `fsc.state.v1` with broken JSON and reloaded: the app opened with the toast "Recovered from backup · The saved state was unreadable. The newest backup was restored.", the designs (including the new "Recovery Probe Custom") were present, and stored state was rewritten as valid JSON. No defect found. Screenshots: `docs/screenshots/rel131-backup-storage.jpg`, `rel131-backup-recovery.jpg`.
- Pushed to `main` (bootstrap commit `a52b089`), removed the temporary workflow (`b0090ff`), dispatched the Release workflow. It completed with success on the Windows runner at 18:42.
- Release v1.3.1 published with installer, MSI, signatures and `latest.json`. Verified: `latest.json` HTTP 200 (version 1.3.1), installer HTTP 206 on a range request, MSI HTTP 200, release page HTTP 200, tag marked latest, not draft, not pre-release.
- Pages landing site: edited `index.html` on `gh-pages` (version 1.3.1 labels, "New in 1.3" bento section for timeline, shaders, variants, components, audio visualizers and marketplace, 22 element types, changelog link, footer link); pushed via a temporary workflow (`86227fe`); Pages build succeeded and the live page shows the new copy. Temporary workflow removed (`d1ef198`).
