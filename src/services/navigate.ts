/** Requests the app shell to switch to another page (currently only Settings). */
let pendingSettingsSection: string | null = null;

export type SettingsSectionId =
  | 'general'
  | 'display'
  | 'care'
  | 'time'
  | 'appearance'
  | 'screensaver'
  | 'performance'
  | 'accessibility'
  | 'storage'
  | 'shortcuts'
  | 'weather'
  | 'about';

/** Settings sections, shared by the Settings page and the command palette. */
export const SETTINGS_SECTIONS: { id: SettingsSectionId; label: string; icon: string }[] = [
  { id: 'general', label: 'General', icon: 'settings' },
  { id: 'display', label: 'Display', icon: 'monitor' },
  { id: 'care', label: 'Always-on care', icon: 'moon' },
  { id: 'time', label: 'Time', icon: 'clock' },
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'screensaver', label: 'Screensaver', icon: 'eye' },
  { id: 'performance', label: 'Performance', icon: 'sparkles' },
  { id: 'accessibility', label: 'Accessibility', icon: 'type' },
  { id: 'storage', label: 'Storage', icon: 'download' },
  { id: 'shortcuts', label: 'Shortcuts', icon: 'studio' },
  { id: 'weather', label: 'Weather', icon: 'cloud' },
  { id: 'about', label: 'About', icon: 'library' },
];

export const SETTINGS_NAVIGATE_PREFIX = 'settings:';

/** Reads the section from a settings navigation event detail, if it carries one. */
export function settingsSectionFromDetail(detail: unknown): string | null {
  if (typeof detail !== 'string' || !detail.startsWith(SETTINGS_NAVIGATE_PREFIX)) return null;
  const section = detail.slice(SETTINGS_NAVIGATE_PREFIX.length).trim();
  return section || null;
}

/** True when a `fsc:navigate` detail asks for Settings (with or without a section). */
export function isSettingsNavigate(detail: unknown): boolean {
  return detail === 'settings' || settingsSectionFromDetail(detail) !== null;
}

/**
 * Asks the shell to open Settings. The section is carried on the event; the
 * shell remembers it only when the navigation is accepted, so cancelling a
 * dirty-draft prompt never leaves a stale section for a later visit.
 */
export function goToSettings(section?: string): void {
  if (!section) pendingSettingsSection = null;
  const detail = section ? `${SETTINGS_NAVIGATE_PREFIX}${section}` : 'settings';
  document.dispatchEvent(new CustomEvent('fsc:navigate', { detail }));
}

/** Remembers a section accepted by the shell; pass null to clear it. */
export function rememberSettingsSection(section: string | null): void {
  pendingSettingsSection = section;
}

/** Reads the section without clearing it (safe for React StrictMode double renders). */
export function peekSettingsSection(): string | null {
  return pendingSettingsSection;
}

/** Reads and clears the section an accepted navigation asked for. */
export function takeSettingsSection(): string | null {
  const section = pendingSettingsSection;
  pendingSettingsSection = null;
  return section;
}

/** Listener used by the shell: reports the requested section (null for bare `settings`). */
export function createAppSettingsNavigationListener(
  onSettings: (section: string | null) => void
): (event: Event) => void {
  return (event) => {
    const detail = (event as CustomEvent<string>).detail;
    if (!isSettingsNavigate(detail)) return;
    onSettings(settingsSectionFromDetail(detail));
  };
}

/** Listener used by Settings while it is already open. */
export function createSettingsSectionListener(onSection: (section: string) => void): (event: Event) => void {
  return (event) => {
    const detail = (event as CustomEvent<string>).detail;
    const requested = settingsSectionFromDetail(detail);
    if (requested) {
      // A handoff remembered by the shell is consumed with the direct event.
      takeSettingsSection();
      onSection(requested);
      return;
    }
    if (detail === 'settings') {
      const pending = takeSettingsSection();
      onSection(pending ?? 'general');
    }
  };
}
