# Daily log

## 2026-12-22 — cycle 1.3.1 (owner-reported defects + release)

- Synced the workspace to remote `main`, which already held PR #1 (`462f9fe`, Presets tab hook order) and PR #2 (`d80a7f3`, `goToSettings` navigation). Kept both unchanged.
- Marketplace scroll: `src/marketplace/Marketplace.tsx` returned a fragment with `.page-head` and `.mkt-layout` as siblings under `.main`, so no element scrolled. Wrapped the content in `<div className="page">`, the same container Library, Studio and Settings use.
- Windows CSP: `src-tauri/tauri.conf.json` `connect-src` changed from `'self' ipc: http://ipc.localhost https://api.open-meteo.com` to also allow `https://raw.githubusercontent.com`, `https://api.github.com` and `https:`. Reason: the webview blocked the official catalog host and third-party HTTPS catalogs, so the installed app showed "Could not reach the server". The rest of the policy is unchanged. Added "Network access and CSP" to `docs/WINDOWS.md` and a note to `docs/MARKETPLACE.md`.
- Version bumped to 1.3.1 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Added `CHANGELOG.md`.
- Tests added: `tests/regressions.test.ts` (navigation handoff, app and Settings wiring, Presets hook order, Marketplace scroll container, CSP hosts and tight directives) and `tests/house-rules.test.ts` (repo-wide scan for internal host names; README points to the GitHub Pages site).
- House rule: rewrote engineering records without internal host names; repo-wide search for those names returns nothing.
- Browser checks on a local production build (`dist` served locally) in Chromium:
  - Studio → Presets tab opened with no console error; preset list rendered; applying a preset changed the canvas.
  - Utilities → Weather settings opened Settings with the Weather section active.
  - Marketplace: catalog synced; real mouse wheel input scrolled the page and reached the Installed list at 1440×900, 1366×700 and 390×844.
- Release 1.3.1: see the release status section in `quality-report.md`.
