# Current state

Updated: 2026-12-22 (UTC)

## Release and repository

- Published version: **v1.3.0** (Windows installer, MSI, signatures and `latest.json` checked on the release).
- `main` holds v1.3.0 plus the verified fixes from this cycle (pending push at time of writing this file): variant duration controls, `design.baseDurationSec`, shader validation on save, marketplace name anti-bloat, README badge fix, new tests, screenshots, engineering records.
- Deployed web app: https://fullscreen-clock-uanaoy.freebuff.site (production deploy at 18:19 UTC, 2026-12-22, includes the variant duration fixes).
- Data schema stays version 1. `baseDurationSec` is optional; designs without it keep the 60 s base hold.

## Quality gates (last run this cycle)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npx vitest run` | 23 files, 259 tests pass |
| `npm run build` | pass |
| `node marketplace/scripts/validate.mjs --all` | 5 submissions valid |
| `node marketplace/scripts/selftest.mjs` | pass, including duplicate-name and built-in-name rejection |
| README check | no `freebuff` string; top badge links to https://nom-nom-hub.github.io/fullscreen-clock/ |

## What works and is verified in a real browser (deployed site)

- Library, Studio, Clock Mode, Settings, Marketplace sync/install (earlier cycles).
- Effects on a text element: chromatic, glitch, VHS, bloom, pixel, and clearing the effect.
- Timeline: two tracks (X, Rotation) with keyframes; Preview movement and Clock Mode movement.
- Variant rotation: base 4 s, variants 3 s / 5 s / 3 s, Glitch transition 900 ms; timing measured from element positions and `fsc-tr-glitch` on every swap.
- Shader editor: valid GLSL applied; invalid GLSL rejected with a message; draft kept; preview keeps rendering; next valid shader clears the error.
- Audio visualizer: Bars, Wave, Ring, Pulse with the demo signal.
- Components: create from two selected elements, list in Elements tab, insert into canvas with nested children.

## Open gaps

- Real microphone input for the audio visualizer (headless Chromium has no microphone; the demo fallback is verified).
- Windows-only behaviour: tray, shortcuts, native multi-window placement, restore at launch, sleep/resume watchdog, updater UI, installed-app screensaver.
- Backup recovery and version restore in a real browser (unit-tested only; next task).
- Windows installer does not yet carry this cycle's variant duration fixes (Release 1.3.1 pending).
- GitHub Pages landing site still shows the pre-v1.3.0 feature list.
