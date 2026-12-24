/** Plain-language descriptions of each area, used by the in-app help screen. */

export const DOCS_BASE_URL = 'https://github.com/Nom-nom-hub/fullscreen-clock/blob/main/';

export interface HelpArea {
  id: string;
  name: string;
  icon: string;
  summary: string;
  /** Path inside the repository, plus an optional `#anchor`. */
  docsPath: string;
  docsLabel: string;
}

export const HELP_AREAS: HelpArea[] = [
  {
    id: 'library',
    name: 'Library',
    icon: 'library',
    summary:
      'Every design you can use is here: the built-in presets plus designs you save, import or install. Open a design in Design Studio, present it full screen, or group designs into collections and playlists.',
    docsPath: 'docs/HELP.md#library',
    docsLabel: 'Library docs',
  },
  {
    id: 'studio',
    name: 'Design Studio',
    icon: 'studio',
    summary:
      'The visual editor for one design. Add and arrange clock elements, text, shapes and widgets, then set layouts, animations and variants. Built-in presets are never overwritten; saving one makes your own copy.',
    docsPath: 'docs/CREATIVE.md',
    docsLabel: 'Studio docs',
  },
  {
    id: 'clock-mode',
    name: 'Clock Mode',
    icon: 'clock',
    summary:
      'The fullscreen clock. It shows the design or playlist for the display, hides the cursor and app chrome, and exits with Escape. The screensaver uses the same screen on an idle timer.',
    docsPath: 'docs/HELP.md#clock-mode',
    docsLabel: 'Clock Mode docs',
  },
  {
    id: 'displays',
    name: 'Displays',
    icon: 'monitor',
    summary:
      'Settings → Display controls what each monitor shows. Assign a design or playlist to each display, set day and night schedules, and choose how the app handles a display that comes or goes.',
    docsPath: 'docs/DISPLAYS.md',
    docsLabel: 'Display docs',
  },
  {
    id: 'utilities',
    name: 'Utilities',
    icon: 'timer',
    summary:
      'Timers, stopwatches, countdowns, Pomodoro sessions and alarms. They keep running while the app is open and notify you when time is up.',
    docsPath: 'docs/HELP.md#utilities',
    docsLabel: 'Utilities docs',
  },
  {
    id: 'marketplace',
    name: 'Marketplace',
    icon: 'grid',
    summary:
      'Browse and install community designs, components, shaders and plugins. Every package is checked before install, and installed designs appear in your Library.',
    docsPath: 'docs/MARKETPLACE.md',
    docsLabel: 'Marketplace docs',
  },
  {
    id: 'settings',
    name: 'Settings',
    icon: 'settings',
    summary:
      'Preferences for startup, time, appearance, screensaver, always-on care, storage, keyboard shortcuts, weather and updates. Changes save automatically on this device.',
    docsPath: 'docs/HELP.md#settings',
    docsLabel: 'Settings docs',
  },
];

export function helpAreaUrl(area: HelpArea): string {
  return `${DOCS_BASE_URL}${area.docsPath}`;
}
