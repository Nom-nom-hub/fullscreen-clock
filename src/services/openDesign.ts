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

export interface OpenDesignCallbacks<T> {
  /** Replace the editor with the target design and show Studio. */
  open: (design: T) => void;
  /** Keep the current draft and navigate to Studio. */
  keepDraft?: () => void;
  /** Ask the user before replacing a different unsaved draft. */
  confirm: (design: T, openAfterConfirm: () => void) => void;
}

/**
 * Applies the plan from `planOpenDesign`. App and tests call this same helper,
 * so a dirty same-design draft is never replaced and a different design is
 * only opened after the confirm callback accepts.
 */
export function guardOpenDesign<T>(
  editor: { design: unknown; dirty: boolean; sourceId: string | null },
  targetId: string,
  target: T,
  callbacks: OpenDesignCallbacks<T>
): 'opened' | 'kept-draft' | 'confirm' {
  const plan = planOpenDesign(editor, targetId);
  if (plan === 'open') {
    callbacks.open(target);
    return 'opened';
  }
  if (plan === 'keep-draft') {
    callbacks.keepDraft?.();
    return 'kept-draft';
  }
  callbacks.confirm(target, () => callbacks.open(target));
  return 'confirm';
}
