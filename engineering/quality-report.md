# Quality report

Cycle: creative verification round, 2026-12-22 (UTC)
Scope: deployed web app https://fullscreen-clock-uanaoy.freebuff.site, repository `Nom-nom-hub/fullscreen-clock` `main`.

## Verified (real browser, deployed build)

| Area | Evidence |
| --- | --- |
| Timeline | Two tracks with keyframes on `minimal-clock`; movement in Preview (left 510 → 552 → 785 px, rotation → 28°) and in Clock Mode (left 558 → 828 → 909 px). Screenshots `creative-timeline-*.png`. |
| Variant rotation | Three variants, rotation on, base 4 s, variants 3 s / 5 s / 3 s, Glitch 900 ms; measured holds ≈4 / 3 / 5 / 3 s and `fsc-tr-glitch` on each swap. Screenshots `creative-variants-*.jpg`. |
| Audio visualizers | Bars, Wave, Ring, Pulse each rendered a 520×260 canvas with changing pixels from the demo signal. Screenshots `creative-audio-*.png`. |
| Custom shader editor | Valid GLSL applied; invalid GLSL rejected with a message; draft kept; preview kept rendering; next valid shader cleared the error. Screenshots `creative-shader-*.png`. |
| Components | Created "Test Lockup" from two selected elements; listed under Elements → Components; inserted with 2 nested children. Screenshots `creative-component-*.png`. |
| Effect presets | Chromatic, glitch, VHS, bloom, pixel each set `data-fx` and computed filter/text-shadow on a text element; clearing works. |

## Fixed (found in this cycle)

1. **Variant duration had no UI control.** Added a "Show for" seconds field to every variant card in Studio → Canvas & background → Variants (persisted on save, clamped 10..3600 s by the inspector, 3..3600 s by the validator). Verified on the deployed build.
2. **Base variant duration was fixed at 60 s.** Added optional `design.baseDurationSec` (3..86400 s, default 60), used by `variantDurationMs`, with a "Base duration" field in the Variants section. Verified on the deployed build.
3. **Custom shader GLSL was not validated when a design was saved from the app.** `sanitizeBackground` now runs `sanitizeShaderGlsl`; invalid code is dropped instead of kept.
4. **README website badge pointed at a freebuff.site address.** Replaced with the GitHub Pages website badge.
5. **Marketplace anti-bloat gap:** duplicate display names and copies of built-in preset names passed validation. The validator now rejects both (normalised names, across packages, designs, shaders and components).

## Automated coverage added

- `tests/creative.test.ts` (6 tests): timeline round trip and sampling/apply, keyframe sanitisation/sort/clamp, variants with `baseDurationSec` and clamping, custom shader valid/invalid validation, effect presets round trip, audio/SVG/component config.
- `tests/marketplace-scripts.test.ts` (2 tests): validator over the real submissions, validator self-test including the new name rules.

Totals after this cycle: `tsc --noEmit` clean, **23 files / 259 tests pass**, production build passes, 5 official submissions valid.

## Not verified

- Real microphone input for audio visualizers (headless Chromium has no microphone; the demo fallback was verified).
- Windows-only paths: tray, shortcuts, native multi-window placement, restore at launch, sleep/resume, updater UI, installed-app screensaver, real multi-display layouts.
- Backup recovery and version restore in a real browser (covered by unit tests only; first item in the next-task queue).
- GitHub Pages landing site content relative to v1.3.0 (it is live and reachable; it still describes the app before creative tools and marketplace).
- The v1.3.0 Windows installer does not contain this cycle's variant duration fixes.
