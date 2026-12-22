/** Requests the app shell to switch to another page (currently only Settings). */
let pendingSettingsSection: string | null = null;

export function goToSettings(section?: string): void {
  pendingSettingsSection = section ?? null;
  document.dispatchEvent(new CustomEvent('fsc:navigate', { detail: 'settings' }));
}

/** Reads and clears the section a previous goToSettings call asked for. */
export function takeSettingsSection(): string | null {
  const section = pendingSettingsSection;
  pendingSettingsSection = null;
  return section;
}
