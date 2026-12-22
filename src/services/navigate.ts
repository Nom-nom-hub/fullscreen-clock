/** Requests the app shell to switch to another page (currently only Settings). */
let pendingSettingsSection: string | null = null;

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

export function goToSettings(section?: string): void {
  pendingSettingsSection = section ?? null;
  const detail = section ? `${SETTINGS_NAVIGATE_PREFIX}${section}` : 'settings';
  document.dispatchEvent(new CustomEvent('fsc:navigate', { detail }));
}

/** Remembers a section requested by a direct `fsc:navigate` event. */
export function rememberSettingsSection(section: string | null): void {
  pendingSettingsSection = section;
}

/** Reads and clears the section a previous goToSettings call asked for. */
export function takeSettingsSection(): string | null {
  const section = pendingSettingsSection;
  pendingSettingsSection = null;
  return section;
}
