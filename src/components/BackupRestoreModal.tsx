import { Button, Icon, Modal, Segmented } from './ui';
import type { BackupInspection } from '../schema/backup';
import { formatByteSize } from '../schema/backup';
import type { FullRestoreMode } from '../store/appStore';

interface Props {
  preview: BackupInspection | null;
  mode: FullRestoreMode;
  onMode: (mode: FullRestoreMode) => void;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
}

function whenLabel(value: string): string {
  if (!value) return 'Unknown date';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

/**
 * Preview and confirmation for a full backup restore. Shows what the file holds,
 * when it was made, checksum state and any newer-schema or corrupt-file warning.
 * Nothing changes until the user confirms.
 */
export function BackupRestoreModal({ preview, mode, onMode, onCancel, onConfirm, busy = false }: Props) {
  if (!preview) return null;

  if (!preview.ok) {
    return (
      <Modal
        open
        title="Backup cannot be restored"
        onClose={busy ? () => undefined : onCancel}
        footer={<Button onClick={onCancel}>Close</Button>}
      >
        <div className="hint-box backup-warning" role="alert">
          <Icon name="warning" size={15} />
          <div>{preview.error}</div>
        </div>
        <p className="import-note" style={{ marginBottom: 0 }}>
          Your current setup was not changed. Pick another backup file, or export a new full backup from Settings.
        </p>
      </Modal>
    );
  }

  const c = preview.counts;
  const modeText = mode === 'replace'
    ? 'Replaces your current designs, settings, alarms, collections, playlists, displays and timers with the backup. A safety copy of your current setup is taken first.'
    : 'Adds designs from the backup that you do not have yet. Your current settings, alarms, collections, playlists, displays and timers stay as they are. A safety copy of your current setup is taken first.';

  return (
    <Modal
      open
      title="Restore backup?"
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button variant="primary" icon={mode === 'replace' ? 'reset' : 'plus'} disabled={busy || !preview.canRestore} onClick={onConfirm}>
            {busy ? 'Restoring…' : mode === 'replace' ? 'Replace everything' : 'Merge backup'}
          </Button>
        </>
      }
    >
      <div className="backup-preview">
        <div className="backup-preview-head">
          <div className="backup-preview-name">{preview.name}</div>
          <span className={`badge ${preview.checksumValid ? 'badge-accent' : ''}`}>
            <Icon name={preview.checksumValid ? 'check' : 'warning'} size={12} />{' '}
            {preview.checksumValid ? 'Checksum verified' : preview.checksumPresent ? 'Checksum mismatch' : 'Checksum missing'}
          </span>
        </div>

        <dl className="backup-preview-meta">
          <div><dt>Made</dt><dd>{whenLabel(preview.exportedAt)}</dd></div>
          <div><dt>App version</dt><dd>{preview.appVersion}</dd></div>
          <div><dt>Schema version</dt><dd>{preview.schemaVersion}</dd></div>
          <div><dt>File size</dt><dd>{formatByteSize(preview.size)}</dd></div>
        </dl>

        {preview.warnings.map((w) => (
          <div className="hint-box backup-warning" role="alert" key={w}>
            <Icon name="warning" size={15} />
            <div>{w}</div>
          </div>
        ))}

        <div className="backup-preview-holds" aria-label="What this backup holds">
          <div className="backup-preview-sub">What this backup holds</div>
          <div className="import-counts">
            <span className="import-count"><strong>{c.designs}</strong> design{c.designs === 1 ? '' : 's'}</span>
            <span className="import-count"><strong>{c.playlists}</strong> playlist{c.playlists === 1 ? '' : 's'}</span>
            <span className="import-count"><strong>{c.collections}</strong> collection{c.collections === 1 ? '' : 's'}</span>
            <span className="import-count"><strong>{c.alarms}</strong> alarm{c.alarms === 1 ? '' : 's'}</span>
            <span className="import-count"><strong>{c.displays}</strong> saved display{c.displays === 1 ? '' : 's'}</span>
          </div>
          {typeof c.newDesigns === 'number' ? (
            <p className="import-note">
              {c.newDesigns === 0
                ? 'All designs in this backup are already in your library.'
                : `${c.newDesigns} design${c.newDesigns === 1 ? ' is' : 's are'} not in your library yet${c.existingDesigns ? `; ${c.existingDesigns} already exist${c.existingDesigns === 1 ? 's' : ''}` : ''}.`}
            </p>
          ) : null}
          <ul className="backup-preview-list">
            {preview.summary.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>

        <div className="backup-mode" role="group" aria-label="Restore mode">
          <div className="backup-preview-sub">How to restore</div>
          <Segmented
            full
            ariaLabel="Restore mode"
            value={mode}
            onChange={(v) => onMode(v as FullRestoreMode)}
            options={[
              { value: 'replace', label: 'Replace everything' },
              { value: 'merge', label: 'Merge' },
            ]}
          />
          <p className="import-note" style={{ marginBottom: 0 }}>{modeText}</p>
        </div>

        {!preview.canRestore ? (
          <p className="import-note" style={{ marginBottom: 0 }}>
            This file cannot be restored because of the warning above. Nothing has changed.
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
