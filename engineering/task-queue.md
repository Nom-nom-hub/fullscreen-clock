# Task queue

Updated: 2026-12-22 (UTC)

## Done in this cycle

| # | Task | Type | Status |
| --- | --- | --- | --- |
| 1 | Browser check: Timeline, two tracks, Preview and Clock Mode movement | verification | done — verified on deployed site |
| 2 | Browser check: variant rotation, per-variant duration, base duration, transition | verification | done — 2 defects found and fixed (D1, D2) |
| 3 | Browser check: audio visualizer modes (Bars, Wave, Ring, Pulse, demo signal) | verification | done; microphone path not verifiable headless |
| 4 | Browser check: custom shader editor, valid and invalid GLSL, recovery | verification | done; found `glsl` not sanitised on save (fixed) |
| 5 | Browser check: component from group + insert from Elements tab | verification | done |
| 6 | Browser check: effect presets chromatic, glitch, VHS, bloom, pixel on a text element | verification | done |
| 7 | Fix D1: no UI control for variant `durationSec` | defect | fixed — "Show for" field per variant |
| 8 | Fix D2: base variant duration hard-coded to 60 s | defect | fixed — `design.baseDurationSec` (3..86400, default 60) + "Base duration" field |
| 9 | Harden: custom shader `glsl` validated on design save | reliability | fixed — `sanitizeShaderGlsl` in `validateDesign` |
| 10 | Automated coverage for the paths checked by hand | tests | done — `tests/creative.test.ts` (6 tests) |
| 11 | Marketplace anti-bloat: reject duplicate display names and built-in preset names | reliability | done — validator lib, self-test, `docs/MARKETPLACE.md`, `marketplace/README.md` |
| 12 | Run marketplace validator and self-test in `npm test` | reliability | done — `tests/marketplace-scripts.test.ts` (2 tests) |
| 13 | README: replace freebuff.site website badge with the GitHub Pages address | house rule | done |

## Next (ordered by value)

| # | Task | Why | First step |
| --- | --- | --- | --- |
| 1 | Real-browser check of backup recovery and version history | Reliability gap: only unit-tested so far. Corrupt or remove a design and confirm recovery from the newest automatic backup, and restore a manual version. | On the deployed site: Settings → Storage → Back up now, corrupt `fsc.state.v1`, reload, check recovery toast and restored designs. |
| 2 | Re-check the GitHub Pages landing site against v1.3.0 | The README website badge points there; the site still describes the app before creative tools and marketplace. | Fetch the site source branch (`gh-pages`), add creative tools and marketplace, update the counts (22 element types). |
| 3 | Select stacked elements on the Studio canvas (Alt+click cycles overlapping elements) | Real use: a large element (for example the audio visualizer) blocks clicks on the clock below; Layers tab works around it. | Add modifier/repeat-click cycling in `Canvas.tsx` selection hit-testing. |
| 4 | Windows Release 1.3.1 with the variant duration fix | Windows users cannot set variant or base durations until the next installer. Needs a version bump and the Release workflow. | Bump `package.json` + `src-tauri` versions, tag, check release assets. |
