import { Button, Modal, Segmented } from './ui';
import type { ImportConflictChoice, PortableImportPlan } from '../services/portable';
import { importPlanCounts } from '../services/portable';

interface Props {
  plan: PortableImportPlan | null;
  choices: Record<number, ImportConflictChoice>;
  onChoice: (index: number, choice: ImportConflictChoice) => void;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
}

/** Shows what an import will do before anything changes, including replace / keep both / skip counts. */
export function ImportPreviewModal({ plan, choices, onChoice, onCancel, onConfirm, busy = false }: Props) {
  if (!plan) return null;
  const counts = importPlanCounts(plan, choices);
  const importing = counts.new + counts.replace + counts.keepBoth;
  const conflicts = plan.items.filter((x) => x.duplicate);
  const newItems = plan.items.filter((x) => !x.duplicate);
  const title = plan.kind === 'bundle' ? 'Import backup and designs' : plan.items.length === 1 ? 'Import design' : 'Import designs';

  return (
    <Modal
      open={!!plan}
      title={title}
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <Button onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button variant="primary" icon="upload" disabled={busy || importing === 0} onClick={onConfirm}>
            {busy ? 'Importing…' : importing === 0 ? 'Nothing to import' : `Import ${importing} ${importing === 1 ? 'design' : 'designs'}`}
          </Button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        This file has {plan.items.length} {plan.items.length === 1 ? 'design' : 'designs'}.
        {plan.duplicateCount > 0
          ? ` ${plan.duplicateCount} ${plan.duplicateCount === 1 ? 'has the same name' : 'have the same name'} as ${plan.duplicateCount === 1 ? 'a design' : 'designs'} already in your library. Choose what to do with each one.`
          : ' No names clash with your library.'}
      </p>

      <div className="import-counts" role="status" aria-label="Import counts">
        <span className="import-count"><strong>{counts.new}</strong> new</span>
        <span className="import-count"><strong>{counts.replace}</strong> replace</span>
        <span className="import-count"><strong>{counts.keepBoth}</strong> keep both</span>
        <span className="import-count"><strong>{counts.skip}</strong> skip</span>
      </div>

      {newItems.length > 0 ? (
        <p className="import-note">
          New: {newItems.map((x) => `“${x.name}”`).join(', ')}
        </p>
      ) : null}

      {conflicts.length > 0 ? (
        <div className="import-conflicts">
          {conflicts.map((item) => {
            const choice = choices[item.index] ?? 'keep';
            const options = item.replaceable
              ? [
                  { value: 'replace', label: 'Replace' },
                  { value: 'keep', label: 'Keep both' },
                  { value: 'skip', label: 'Skip' },
                ]
              : [
                  { value: 'keep', label: 'Keep both' },
                  { value: 'skip', label: 'Skip' },
                ];
            return (
              <div className="setting-row import-conflict-row" key={item.index}>
                <div className="setting-row-text">
                  <div className="setting-row-label">“{item.name}”</div>
                  <div className="setting-row-desc">
                    {item.replaceable
                      ? 'Same name as a design in your library. Replace keeps its id, collections, displays and saved windows. Keep both adds a renamed copy. Skip leaves your library unchanged.'
                      : 'Same name as a built-in preset. Presets are never replaced; Keep both adds a renamed copy.'}
                  </div>
                </div>
                <div className="setting-row-ctl import-choice">
                  <Segmented
                    full
                    ariaLabel={`Import choice for ${item.name}`}
                    value={choice}
                    onChange={(v) => onChoice(item.index, v as ImportConflictChoice)}
                    options={options}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {plan.collectionCount > 0 || plan.alarmCount > 0 ? (
        <p className="import-note" style={{ marginBottom: 0 }}>
          Also included:
          {plan.collectionCount > 0 ? ` ${plan.collectionCount} ${plan.collectionCount === 1 ? 'collection' : 'collections'}` : ''}
          {plan.collectionCount > 0 && plan.alarmCount > 0 ? ' and' : ''}
          {plan.alarmCount > 0 ? ` ${plan.alarmCount} ${plan.alarmCount === 1 ? 'alarm' : 'alarms'}` : ''}.
          Existing collections with the same name are merged, not replaced.
        </p>
      ) : null}

      {importing === 0 ? (
        <div className="hint-box" style={{ marginTop: '0.7rem' }}>
          <div>All designs are skipped, so nothing will change. Choose Keep both or Replace to import at least one design.</div>
        </div>
      ) : null}
    </Modal>
  );
}
