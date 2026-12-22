# Creative expansion

This page describes the creative features added in v1.3.0: the schema fields, how the renderer
behaves, and how installed plugins extend the engine.

## Timeline animation

A design can carry one `timeline`:

```ts
interface Timeline {
  duration: number; // ms, 200..600000
  loop: boolean;
  tracks: TimelineTrack[]; // one track per element + property
}
interface TimelineTrack {
  id: string;
  elementId: string;
  property: 'x' | 'y' | 'scale' | 'rotation' | 'opacity';
  keyframes: TimelineKeyframe[]; // sorted by t
}
interface TimelineKeyframe {
  id: string;
  t: number; // ms from the start
  value: number;
  easing: 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out';
}
```

- `x` and `y` are pixel offsets from the element position, `scale` is a multiplier, `rotation` is a
  degree offset and `opacity` multiplies the element opacity (result clamped to 0..1).
- The later keyframe's easing applies to the segment before it.
- `src/clock/timeline.ts` holds the pure sampler (`sampleTimeline`, `applyTimeline`).
- `Stage` plays the timeline with `requestAnimationFrame` when `timelineTime` is `undefined`.
  A non-negative `timelineTime` renders a static frame at that time (the editor scrubs with this).
  A negative value turns timeline playback off. Reduced-motion settings disable auto-play.
- Values before the first keyframe and after the last keyframe clamp to that keyframe.

## Selecting stacked elements on the Studio canvas

- A plain click selects the topmost element under the pointer, as before.
- Alt+click cycles through every visible element under the pointer, topmost first, and wraps.
- A second click on the same spot (no pointer movement, no Alt) also steps down the stack and
  wraps. A drag that starts on an already selected element moves that element and does not cycle.
- The pick order and cycle helper live in `src/editor/stackPick.ts` and are covered by
  `tests/stack-pick.test.ts`.

## Design variants and transitions

- `design.variants` holds up to 12 `DesignVariant` objects. Variant 0 is the base design itself;
  variant `i` (`1..n`) replaces `elements`, optionally `background` and `accent`.
- `variantMode: 'rotate'` makes Clock Mode cycle through the base design and all variants.
  Each variant stays for its `durationSec` (clamped to 3..3600 s by the validator); the base design
  stays for `design.baseDurationSec` (optional, 3..86400 s, default 60 s). In Studio → Canvas &
  background → Variants, every variant has a "Show for" field and the base has a "Base duration"
  field. `src/clock/variants.ts` has the helpers
  (`variantCount`, `applyVariant`, `variantDurationMs`, `variantTransition`).
- `Transition` (`none | crossfade | slide | zoom | blur | wipe | flip | glitch`, duration, easing)
  is used on variant swaps and on clock entry. A variant's own `transition` overrides the
  design-level `design.transition`.
- Element animations gain `blur-in`, `flip-x`, `flip-y`, `wipe`, `reveal`, `spring`, `zoom` and
  `glitch`, plus the `spring` and `back` easings (mapped to CSS cubic-beziers).

## SVG assets

- New element type `svg` with `config.svg` (markup), `config.tint` and `config.label`.
- `src/services/svg.ts` sanitizes every SVG against a fixed allowlist: static SVG tags only
  (`svg`, `g`, `defs`, shapes, gradients, `clipPath`, `mask`, `pattern`, `marker`, `filter`
  primitives, `text`, `title`, `desc`). Scripts, `foreignObject`, `style`, `iframe`, `object`,
  `embed`, event handler attributes, `style` attributes, `javascript:` URLs and non-local
  `url(...)` references are removed. Tag and attribute spelling is restored to canonical SVG case
  (`linearGradient`, `viewBox`, `gradientUnits`, ...).
- The sanitizer runs when a design is validated and again in the renderer (`SvgView`).

## Ambient widgets

- New element type `widget` with `config.widget`: `moon-phase`, `sun-arc`, `calendar-month`.
  Shared config: `accentColor`, `textColor`, `trackColor`, `showLabel`.
- Pure math lives in `src/clock/ambient.ts`: `moonPhase(date)` (synodic phase, illumination,
  waxing, name), `sunTimesUTC(date, lat, lon)` (sunrise/sunset in UTC minutes, daylight length,
  daylight progress, up flag, altitude; handles polar day and night) and `monthGrid(year, month,
  weekStartsOn)` (42 cells). `sun-arc` reads latitude and longitude from `settings.weather`.

## Audio-reactive visualizations

- New element type `audio-viz` with `config.mode` (`bars`, `wave`, `ring`, `pulse`), `config.source`
  (`demo` or `mic`), `bars` (8..96), `color`, `color2`, `trackColor`, `sensitivity` (0.2..3) and
  `mirror`.
- `demo` draws a smooth synthetic signal, so the element works without any permission.
- `mic` uses `src/services/audio.ts`: `getUserMedia({ audio: true })` → `AudioContext` →
  `AnalyserNode` (fft 512). The visualization shows an **Enable microphone** button until the user
  grants access; when access fails it reports the error and falls back to the demo signal.
  The analysis loop runs only while at least one visualization is subscribed.
- Pure helpers: `bandsFromFrequencyData`, `waveformPoints`, `peakLevel`.

## Reusable components

- A `ReusableComponent` is a named list of elements in component coordinates ((0,0) is the top-left
  of the component box) plus `width` and `height`. User components live in app state and persist
  with backups; plugin components arrive from the marketplace.
- New element type `component` with `config.componentId`. `ComponentView` resolves the component
  through `src/clock/componentRegistry.ts` (the store pushes the current list with
  `setRuntimeComponents`), scales it to fit the element box and renders the children.
- Nesting is capped at two levels and missing components show a neutral placeholder, so cycles
  and deleted components never break a clock.

## Custom shaders and effects

- Background type `shader` uses `background.shader`:
  `preset` (`aurora`, `plasma`, `waves`, `ripple`, `nebula`, `custom`), `speed` (0.05..5),
  `intensity` (0..2), `color1..3`, optional `pluginShaderId` and `glsl`.
- Builtin bodies and installed plugin shaders live in `src/clock/shaderRegistry.ts`
  (`listShaders`, `getShaderBody`, `registerPluginShaders`).
- `src/clock/ShaderBackground.tsx` renders a full-screen WebGL1 triangle. The fragment body is
  wrapped with `SHADER_HEADER` / `wrapFragmentShader` from `src/services/shaderCode.ts`, which
  provides `u_resolution`, `u_time` (seconds × speed), `u_c1..u_c3` and `u_intensity`.
  The same `sanitizeShaderGlsl` rules (no preprocessor, no loops, no texture sampling, must define
  `void main` and write `gl_FragColor`) guard plugin shaders, inline GLSL and marketplace
  submissions. When WebGL or the shader fails, a CSS gradient fallback is shown.
- Element post effects live in `style.effects`: `preset` (`none`, `chromatic`, `glitch`, `vhs`,
  `bloom`, `pixel`) and `intensity` (0..1). Filters are composed with the existing blur, glow and
  shadow filters in `contentStyle`; `glitch` and `vhs` add their overlay in `clock.css`.

## How plugins extend the engine

A marketplace plugin package can contribute:

- `designs`: validated with `validateDesign` and added to the library as imported designs.
- `components`: sanitized with `sanitizeComponent` and added with `source: 'plugin'`.
- `shaders`: validated with `sanitizeShaderGlsl`, stored in marketplace state and pushed to the
  shader registry, where they appear as `custom` shader presets (`pluginShaderId`).

The app store calls `setRuntimeComponents` and `registerPluginShaders` after every change, so an
installed or uninstalled plugin takes effect immediately.
