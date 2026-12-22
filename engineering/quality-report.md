# Quality report

Cycle: 1.3.2, 2026-12-22 (UTC)
Scope: repository `Nom-nom-hub/fullscreen-clock` `main`, release v1.3.2, live catalog and raw submissions on the live host, local production build of the web app (Chromium), GitHub Pages landing site.

## Release 1.3.2

| Check | Result |
| --- | --- |
| Version | 1.3.2 in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`; `CHANGELOG.md` 1.3.2 section added |
| Tag | `v1.3.2` exists (commit `f6c014f`) |
| Release workflow | Run `51150078339` on `windows-latest` completed with success; installer, MSI, `.sig` files and `latest.json` published |
| Latest | `releases/latest` → `v1.3.2`, not draft, not pre-release |
| `latest.json` | HTTP 200, `"version": "1.3.2"`, signed installer URL for `v1.3.2` |
| Installer URL | HTTP 206 to a range request (1024 bytes) |
| MSI URL | HTTP 200 (3,592,192 bytes) |
| Release page | HTTP 200 |

First attempt (run `51147942676`) built the app but failed in "Publish release" because `gh release create --target <sha>` was called when tag `v1.3.2` already existed. Fixed in `.github/workflows/release.yml` (`d2e4b29`): publish from the existing tag with `--verify-tag`, log the publish step. Second run succeeded.

## Live catalog check (live host, not local files)

| Check | Result |
| --- | --- |
| Live catalog | `marketplace/catalog.json`, generatedAt 2026-12-22T18:54:33Z, 53 items: 51 designs, 2 plugins |
| Raw submissions | 51/51 design JSONs fetched from the live host; byte-identical (MD5) to the fixed local files |
| Studio palettes | 4 of 4 distinct (fern, lagoon, indigo, rose) |
| OLED palettes | 4 of 4 distinct |
| Retro palettes | 4 of 4 distinct |
| Ambient palettes | 4 of 4 distinct |
| Minimalist White palettes | 4 of 4 distinct |
| Hour cycle | 45 `"hourCycle"` values in the live designs, all `"inherit"` |

## Local production build (Chromium)

- Marketplace → Sync catalog fetched the live catalog: "53 items · updated just now".
- Installed Studio Rose and OLED Fern from the live catalog; local state held both designs.
- Clock Mode at 1600×900: Studio Rose shows the rose accent rule, rose progress bar and warm dark background; OLED Fern shows the green glowing word clock and green rule. Text and date sit inside the canvas and are legible. Screenshots `docs/screenshots/rel132-studio-rose.jpg`, `docs/screenshots/rel132-oled-fern.jpg`.
- No console or page error during sync, install and Clock Mode.

## Docs and site

- Landing site (`gh-pages` commit `c2541a5`): live page has "New in 1.3.2" with three cards (marketplace palettes fixed, click through stacked elements, hour cycle follows your setting) and version 1.3.2 in the hero, feature text and download copy.
- `CHANGELOG.md`: 1.3.2 section covers the palette fixes, stacked-click cycling and the hour-cycle fix.
- `docs/WINDOWS.md`: section "Hour cycle and older designs" says older copied designs keep their stored switch and tells how to set an element back to "App" (Studio → select Digital Clock, Flip Clock or World Clock → Inspector → Time → Hour cycle → App).
- README: release bullet at v1.3.2, new verification bullet, website badge kept, tests badge 278.

Checks: `tsc --noEmit` pass, `vitest run` 27 files / 278 tests pass, `npm run build` pass, marketplace validator pass (53 submissions), validator self-test pass, repo-wide search for internal host names clean.

## Not verified (Windows PC only)

- Nothing was run on a real Windows PC.
- The installed 1.3.2 app was not opened: installer run and SmartScreen warning (installers are not code-signed), Marketplace sync and install in the desktop webview, tray, shortcuts, native clock windows and multi-monitor placement, window restore at launch, sleep/resume, updater UI receiving 1.3.2, installed-app screensaver.
- Real microphone input for audio visualizers.
- Studio → History restore in a browser (unit-tested only).
