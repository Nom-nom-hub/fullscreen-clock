export type OpenDesignPlan = 'open' | 'keep-draft' | 'confirm';

/**
 * Decides how an "open in Design Studio" request should be handled when the editor
 * may hold unsaved changes. A draft of the same design is kept, never overwritten.
 */
export function planOpenDesign(
  editor: { design: unknown; dirty: boolean; sourceId: string | null },
  targetId: string
): OpenDesignPlan {
  if (!editor.design || !editor.dirty) return 'open';
  return editor.sourceId === targetId ? 'keep-draft' : 'confirm';
}
