import type { Design } from '../schema/types';
import { safeFileName } from '../schema/io';
import type { ImportConflictChoice, PortableImportOutcome, PortableImportPlan } from '../services/portable';
import type { ToastEvent } from '../services/notify';

/** Preselect Keep both for designs that already exist; new designs start on the default. */
export function initialImportChoices(plan: PortableImportPlan): Record<number, ImportConflictChoice> {
  const initial: Record<number, ImportConflictChoice> = {};
  for (const item of plan.items) if (item.duplicate) initial[item.index] = 'keep';
  return initial;
}

/** Build the toast shown after a portable import finishes. */
export function importOutcomeToast(outcome: PortableImportOutcome): ToastEvent {
  const names = [...outcome.replaced, ...outcome.added].map((d) => d.name).join(', ');
  const parts: string[] = [`${outcome.added.length} added`];
  if (outcome.replaced.length) parts.push(`${outcome.replaced.length} replaced`);
  if (outcome.skipped) parts.push(`${outcome.skipped} skipped`);
  const body = `${names}${outcome.warnings.length ? ` · ${outcome.warnings[0]}` : ''}${outcome.skipped ? ` · ${parts.join(', ')}` : outcome.replaced.length ? ` · ${parts.join(', ')}` : ''}${outcome.settingsRestored ? ' · settings restored' : ''}`;
  return {
    title: outcome.importedCount === 0
      ? 'Nothing imported'
      : `Imported ${outcome.importedCount} ${outcome.importedCount === 1 ? 'design' : 'designs'}`,
    body,
    tone: outcome.importedCount === 0 ? 'info' : 'success',
  };
}

/** Default selection for Export set: custom and imported designs, not built-in presets. */
export function defaultExportSelection(designs: Design[]): string[] {
  return designs.filter((d) => d.origin !== 'builtin').map((d) => d.id);
}

/** File name and success body for one exported design. */
export function singleExportFile(design: Design, assetCount: number): { name: string; body: string } {
  const name = safeFileName(design.name, 'json');
  const body = `${name} downloaded${assetCount ? ` · ${assetCount} video ${assetCount === 1 ? 'file' : 'files'} included` : ''}`;
  return { name, body };
}

/** File name and success body for a full backup export. */
export function backupExportFile(assetCount: number): { name: string; body: string } {
  const name = safeFileName('fullscreen-clock-backup', 'json');
  const body = `Your designs, alarms and settings are in one file${assetCount ? `, with ${assetCount} video ${assetCount === 1 ? 'file' : 'files'}` : ''}.`;
  return { name, body };
}

/** File name and success body for a set of exported designs. */
export function designSetExportFile(designs: Design[], assetCount: number): { name: string; body: string } {
  const name = safeFileName(designs.length === 1 ? designs[0].name : `fullscreen-clock-designs-${designs.length}`, 'json');
  const body = `${designs.length} ${designs.length === 1 ? 'design' : 'designs'} in one file${assetCount ? `, with ${assetCount} video ${assetCount === 1 ? 'file' : 'files'}` : ''}.`;
  return { name, body };
}
