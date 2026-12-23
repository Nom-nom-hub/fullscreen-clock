# Always-on care

Fullscreen Clock is often left running for hours or days. Version 1.10.0 adds three protections for those screens, all in **Settings → Always-on care**: pixel shift, night dimming and screen off hours. Every control is saved as you change it. Schedules use this device's local clock.

## Pixel shift

- **On by default** for every fullscreen clock window. Turn it off or change the amount in Settings.
- Moves the whole clock by up to the chosen amount, once per minute. The amount is 2 to 20 px (default 6 px).
- The path is a small eight-step loop around the centre. Each move glides into place over about 1.4 seconds, so it never looks like a jump.
- Each display gets its own step phase from its display key, so two monitors never shift in sync.
- The stage is overscanned slightly while shift is active, so no black edge appears at the screen border.
- Shift pauses while screen off hours are active.

## Night dimming

Each display has its own schedule:

- **Start** and **end** times. Start is inclusive and end is exclusive. Overnight windows such as 22:00 to 07:00 work across midnight.
- **Dim by** 15% to 85% (default 55%). This is the opacity of a black layer over the design at full night.
- **Ramp** 0 to 60 minutes (default 10). The level rises from 0 at the start time to full night after the ramp, stays full, then falls back to 0 at the end time. The ramp is clamped to half the window, so short windows still reach full night.
- **Warmth** 0% to 100% (default 60%). A warm amber layer in `multiply` blend mode shifts the colour temperature down without a GPU-heavy filter.
- The overlay sits above the design in both clock tones and works with any design: solid, image, video, animated, shader or plain elements.
- **Editor preview:** in Design Studio, press the moon button in the canvas toolbar. The canvas shows the full target effect and a pill such as `Night dimming preview · 60% dim · 80% warm`. The preview uses the saved values even while the schedule is off.
- Start and end at the same time means dimming stays off. Settings says so.

## Screen off hours

Each display can blank the clock during chosen hours, for example 23:00 to 07:00.

- While the window is active the clock is black, and pixel shift and dimming layers are idle.
- At the end time the clock comes back by itself. Equal start and end times keep the screen on.
- It **never traps you:** any mouse movement or key shows the clock and hides the black layer for 60 seconds; after that quiet time it returns to black while the schedule is still active. A short note says when the clock will blank again. **Esc always exits** (or opens Studio if that is your Esc choice), even while the screen is black.
- A screensaver window also exits on any input, so a blanked clock window can always be closed.
- The state is re-evaluated on every five-second care check and immediately on wake or focus return.

## Wake from sleep

After sleep the app does not wait for a stale timer:

- `TimeService.resync()` wakes clock subscribers at once; the next tick reads the real system clock.
- A `fsc:resume` event makes the care check, the minute scheduler and the playlist timer re-evaluate immediately.
- Night dimming and screen off are pure functions of the current time, so they jump straight to the correct state (for example, off at 07:30 after sleeping through the night).
- Playlists already select from wall-clock time; the resume event recomputes the slot at once. The next rotation or day-window boundary is then rescheduled.
- Desktop clock windows also refresh their window geometry and fullscreen state through the shell's `system-resume` event.

Fake-clock tests cover schedules across midnight, ramp levels, the eight-step pixel shift cycle, wake re-evaluation, playlist slots across a sleep jump, `TimeService.resync()` and settings round trips.

## Settings and storage

- `Settings → Always-on care` holds all three cards: pixel shift, night dimming and screen off hours. It shows a row per display, with real switches, time inputs and sliders. Status badges show `Dimming now`, `Scheduled`, `Screen off now` or `Off`.
- Values live in `settings.care` in the saved state. Bad imported values are clamped or fall back to defaults. Keyed schedule maps replace old entries instead of merging stale displays.
- One display uses the key `primary`. Multiple displays use their stable display key, with a fallback to the primary schedule and legacy numeric monitor ids. The defaults are pixel shift on at 6 px, dimming off (22:00–07:00, 55%, 10 minute ramp, 60% warmth) and screen off off (23:00–07:00).

## Long-run performance

Measured in the production web build in cloud Chromium (not the Windows app), viewport 1920 × 1080, active tab, fullscreen clock with a remote MP4 video background, a rotating playlist with two designs, a pulsing clock element and a progress element. Each window: 20 seconds after a 5-second settle, idle with no input. CPU is Chromium `TaskDuration` divided by wall time for the page renderer; memory is Chromium JS heap for the page. They are not total Windows process memory or GPU decode cost.

| Metric, 20 s idle | 1.9.0 before | 1.10.0 after |
| --- | ---: | ---: |
| Idle CPU (renderer tasks / wall) | 3.84% | 0.81% (repeat 1.05%) |
| Script time | 0.39% | 0.13% |
| Layout time | 5.79 ms/s | 0.02 ms/s |
| Layout count | 1203 | 1 |
| Style recalc time | 8.0 ms/s | 0.76 ms/s |
| JS heap | 7.5 MB | 5.4 MB (5.25 MB after GC) |

What changed:

- `TimeService` no longer wakes on `requestAnimationFrame` every frame for ordinary 1 s/15 s/60 s subscribers. It uses one shared timer aligned to the next real boundary. A frame loop runs only when a subscriber needs under 100 ms (milliseconds display or smooth analog hands).
- Linear progress used a `width` transition restarted every 250 ms by a `useTimeTick(250)`. It now updates at 1 s for countdowns, 15 s for day progress and 60 s for week/month/year, and animates `transform: scaleX()` so no layout runs per frame.
- Ambient widgets share the time service instead of each running its own interval.
- Always-on care checks every 5 seconds and keeps the same state object when nothing visible changed, so the clock does not re-render.

On a real Windows PC, verify idle CPU, GPU and memory while a Tauri clock window has a local video background and a playlist, and while a display is dimmed or in screen off hours.

## What still needs a real Windows PC

- Pixel shift, night dimming and screen off hours inside native Tauri clock windows and the Windows screensaver.
- The system resume event from sleep on real Windows hardware, including an overnight sleep across a screen off window end.
- Mixed-DPI multi-display schedules and how much GPU/CPU a local video background uses long term.
- The installed 1.10.0 update over 1.9.0. The installer is still unsigned, so Windows SmartScreen warns on first run.
