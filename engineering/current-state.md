# Current state

Updated: 2026-12-22 (UTC), cycle 1.3.1

## Release and repository

- Latest published version: **v1.3.1** (Release workflow on `main`, tag `v1.3.1`). Windows installer, MSI, signatures and `latest.json` are attached to the GitHub release.
- Previous version: v1.3.0.
- `main` also carries the v1.3.0 creative expansion, the v1.3.0 tag and the two owner fixes merged as PR #1 (`462f9fe`) and PR #2 (`d80a7f3`).
- Public site: https://nom-nom-hub.github.io/fullscreen-clock/ (GitHub Pages, `gh-pages` branch). This is the only public site the repository, docs and app refer to.
- Web app checks run on a local production build (`npm run build`, then serve `dist`). No hosted web copy is used for checks.

## Quality gates (last run this cycle)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 25 files, 267 tests pass |
| `npm run build` | pass |
| `node marketplace/scripts/validate.mjs --all` | 5 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass |
| Repo-wide search for internal host names | no matches |

## Changes in 1.3.1

- Presets tab crash fixed (PR #1, kept) and covered by `tests/regressions.test.ts`.
- Utilities → Weather settings navigation fixed (PR #2, kept) and covered by `tests/regressions.test.ts`.
- Marketplace page wrapped in `.page`, the same scroll container as Library, Studio and Settings.
- Windows CSP `connect-src` now allows `https://raw.githubusercontent.com`, `https://api.github.com` and `https:` so catalog sync and install work in the installed app and third-party HTTPS sources work. Documented in `docs/WINDOWS.md` and `docs/MARKETPLACE.md`.
- Variant duration fields ("Show for") and "Base duration" (`design.baseDurationSec`), shader GLSL validation on save, marketplace anti-bloat name rules (all carried from the previous cycle into this release).
- Changelog added (`CHANGELOG.md`); Pages landing site updated for 1.3.1.

## Verified in a real browser this cycle (local production build, Chromium)

- Studio → Presets tab: opens without React error #310, shows the preset list, applies a preset.
- Utilities → Weather settings: opens Settings with the Weather section active.
- Marketplace scrolling with real mouse wheel input at 1440×900, 1366×700 and 390×844: the page scrolls and the Installed section is reachable.
- README, docs and engineering files contain no internal hosting host names.

## Open gaps

- Windows-only paths were not run here (no Windows machine and no Rust toolchain in this environment): tray, shortcuts, native multi-window placement, restore at launch, sleep/resume, updater UI, installed-app screensaver, and the Marketplace sync inside the installed desktop shell.
- Real microphone input for audio visualizers.
- Backup recovery and version restore in a real browser (unit-tested only; next task).
- The in-app updater flow as a user sees it on Windows.
