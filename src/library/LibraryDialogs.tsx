import type { Dispatch, SetStateAction } from 'react';
import { Button, Modal, Segmented, Select, TextInput, Toggle } from '../components/ui';
import { ImportPreviewModal } from '../components/ImportPreviewModal';
import type { Collection, Design } from '../schema/types';
import type { ImportConflictChoice, PortableImportPlan } from '../services/portable';
import type { MonitorInfo } from '../services/desktop';
import { isDesktop } from '../services/desktop';
import { monitorKey } from '../services/monitors';
import { appStore, type AppState } from '../store/appStore';
import { toast } from '../services/notify';

export interface LibraryDialogsProps {
  app: AppState;
  monitors: MonitorInfo[];
  renameTarget: Design | null;
  renameValue: string;
  setRenameTarget: Dispatch<SetStateAction<Design | null>>;
  setRenameValue: Dispatch<SetStateAction<string>>;
  deleteTarget: Design | null;
  setDeleteTarget: Dispatch<SetStateAction<Design | null>>;
  bulkAction: 'add' | 'move' | null;
  setBulkAction: Dispatch<SetStateAction<'add' | 'move' | null>>;
  selectedIds: string[];
  applyBulkToCollection: (targetId: string, mode: 'add' | 'move') => void;
  bulkNewCollection: string;
  setBulkNewCollection: Dispatch<SetStateAction<string>>;
  bulkCreateCollection: () => void;
  collectionTarget: Design | null;
  setCollectionTarget: Dispatch<SetStateAction<Design | null>>;
  newCollectionName: string;
  setNewCollectionName: Dispatch<SetStateAction<string>>;
  displayTarget: Design | null;
  setDisplayTarget: Dispatch<SetStateAction<Design | null>>;
  openOnDisplay: () => void;
  displayKey: string;
  setDisplayKey: Dispatch<SetStateAction<string>>;
  displayTone: 'auto' | 'dark' | 'light';
  setDisplayTone: Dispatch<SetStateAction<'auto' | 'dark' | 'light'>>;
  displayTop: boolean;
  setDisplayTop: Dispatch<SetStateAction<boolean>>;
  displaySave: boolean;
  setDisplaySave: Dispatch<SetStateAction<boolean>>;
  exportOpen: boolean;
  setExportOpen: Dispatch<SetStateAction<boolean>>;
  exportBusy: boolean;
  exportSelected: string[];
  setExportSelected: Dispatch<SetStateAction<string[]>>;
  exportSet: () => Promise<void>;
  importPlan: PortableImportPlan | null;
  importChoices: Record<number, ImportConflictChoice>;
  setImportChoices: Dispatch<SetStateAction<Record<number, ImportConflictChoice>>>;
  importBusy: boolean;
  setImportPlan: Dispatch<SetStateAction<PortableImportPlan | null>>;
  setPendingImportText: Dispatch<SetStateAction<string | null>>;
  confirmImport: () => Promise<void>;
  renameCollectionTarget: Collection | null;
  setRenameCollectionTarget: Dispatch<SetStateAction<Collection | null>>;
  renameCollectionValue: string;
  setRenameCollectionValue: Dispatch<SetStateAction<string>>;
  newCollectionOpen: boolean;
  setNewCollectionOpen: Dispatch<SetStateAction<boolean>>;
  setCollectionId: Dispatch<SetStateAction<string | null>>;
}

/** All modal dialogs owned by the Library screen. */
export function LibraryDialogs(props: LibraryDialogsProps) {
  const {
    app,
    monitors,
    renameTarget, renameValue, setRenameTarget, setRenameValue,
    deleteTarget, setDeleteTarget,
    bulkAction, setBulkAction, selectedIds, applyBulkToCollection,
    bulkNewCollection, setBulkNewCollection, bulkCreateCollection,
    collectionTarget, setCollectionTarget,
    newCollectionName, setNewCollectionName,
    displayTarget, setDisplayTarget, openOnDisplay,
    displayKey, setDisplayKey, displayTone, setDisplayTone,
    displayTop, setDisplayTop, displaySave, setDisplaySave,
    exportOpen, setExportOpen, exportBusy, exportSelected, setExportSelected, exportSet,
    importPlan, importChoices, setImportChoices, importBusy, setImportPlan, setPendingImportText, confirmImport,
    renameCollectionTarget, setRenameCollectionTarget, renameCollectionValue, setRenameCollectionValue,
    newCollectionOpen, setNewCollectionOpen, setCollectionId,
  } = props;

  return (
    <>
      {/* Rename modal */}
      <Modal
        open={!!renameTarget}
        title="Rename design"
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <Button onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (renameTarget && appStore.renameDesign(renameTarget.id, renameValue)) {
                  setRenameTarget(null);
                }
              }}
            >
              Rename
            </Button>
          </>
        }
      >
        <TextInput value={renameValue} onChange={setRenameValue} maxLength={80} autoFocus ariaLabel="New design name" onKeyDown={(e) => {
          if (e.key === 'Enter' && renameTarget) {
            if (appStore.renameDesign(renameTarget.id, renameValue)) setRenameTarget(null);
          }
        }} />
      </Modal>

      {/* Delete modal */}
      <Modal
        open={!!deleteTarget}
        title="Delete design?"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              icon="trash"
              onClick={() => {
                if (deleteTarget) {
                  appStore.deleteDesign(deleteTarget.id);
                  toast({ title: 'Design deleted', body: deleteTarget.name, tone: 'info' });
                }
                setDeleteTarget(null);
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          “{deleteTarget?.name}” will be removed from this device. This cannot be undone. Built-in presets are never deleted.
        </p>
      </Modal>

      {/* Bulk add / move to collection modal */}
      <Modal
        open={!!bulkAction}
        title={bulkAction === 'move' ? `Move ${selectedIds.length} selected to a collection` : `Add ${selectedIds.length} selected to a collection`}
        onClose={() => setBulkAction(null)}
      >
        <p style={{ marginTop: 0 }}>
          {selectedIds.length === 1 ? '1 design is selected.' : `${selectedIds.length} designs are selected.`}{' '}
          {bulkAction === 'move' ? 'Moving removes them from every other collection.' : 'Adding keeps them in their other collections too.'}
        </p>
        {app.collections.length === 0 ? (
          <p>No collections yet. Create one below to group the selected designs.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {app.collections.map((c) => {
              const allIn = selectedIds.every((id) => c.designIds.includes(id));
              return (
                <div key={c.id} className="setting-row collection-pick-row" style={{ padding: '0.45rem 0' }}>
                  <div className="setting-row-text">
                    <div className="setting-row-label">{c.name}</div>
                    <div className="setting-row-desc">{c.designIds.length} {c.designIds.length === 1 ? 'design' : 'designs'}{allIn ? ' · includes all selected' : ''}</div>
                  </div>
                  <div className="setting-row-ctl collection-pick-actions">
                    <Button size="sm" variant={allIn && bulkAction !== 'move' ? 'accentSoft' : 'default'} icon={bulkAction === 'move' ? 'front' : allIn ? 'check' : 'plus'} onClick={() => applyBulkToCollection(c.id, bulkAction === 'move' ? 'move' : 'add')}>
                      {bulkAction === 'move' ? `Move here` : allIn ? 'Included' : 'Add here'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem' }}>
          <TextInput value={bulkNewCollection} onChange={setBulkNewCollection} placeholder="New collection name" maxLength={60} ariaLabel="New collection name for selected designs" />
          <Button icon="plus" onClick={bulkCreateCollection}>Create and {bulkAction === 'move' ? 'move' : 'add'}</Button>
        </div>
      </Modal>

      {/* Collections modal */}
      <Modal open={!!collectionTarget} title={`Collections · ${collectionTarget?.name ?? ''}`} onClose={() => setCollectionTarget(null)}>
        {app.collections.length === 0 ? (
          <p style={{ marginTop: 0 }}>No collections yet. Create one to group designs for a room, a mood or a monitor.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {app.collections.map((c) => {
              const inCol = !!collectionTarget && c.designIds.includes(collectionTarget.id);
              const inOther = !!collectionTarget && app.collections.some((x) => x.id !== c.id && x.designIds.includes(collectionTarget.id));
              return (
                <div key={c.id} className="setting-row collection-pick-row" style={{ padding: '0.45rem 0' }}>
                  <div className="setting-row-text">
                    <div className="setting-row-label">{c.name}</div>
                    <div className="setting-row-desc">{c.designIds.length} {c.designIds.length === 1 ? 'design' : 'designs'}{inCol ? ' · includes this design' : ''}</div>
                  </div>
                  <div className="setting-row-ctl collection-pick-actions">
                    {inOther && !inCol ? (
                      <Button size="sm" icon="front" title={`Move to ${c.name} from the other collections`} onClick={() => {
                        if (!collectionTarget) return;
                        for (const other of app.collections) if (other.id !== c.id) appStore.removeFromCollection(other.id, collectionTarget.id);
                        appStore.addToCollection(c.id, collectionTarget.id);
                        toast({ title: 'Moved to collection', body: `${collectionTarget.name} · ${c.name}`, tone: 'success' });
                      }}>Move here</Button>
                    ) : null}
                    <Button size="sm" variant={inCol ? 'accentSoft' : 'default'} icon={inCol ? 'check' : 'plus'} onClick={() => collectionTarget && appStore.toggleInCollection(c.id, collectionTarget.id)}>
                      {inCol ? 'Included' : 'Add'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem' }}>
          <TextInput value={newCollectionName} onChange={setNewCollectionName} placeholder="New collection name" maxLength={60} ariaLabel="New collection name" />
          <Button
            icon="plus"
            onClick={() => {
              const name = newCollectionName.trim();
              if (!name || !collectionTarget) return;
              const existing = app.collections.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
              const existed = !!existing;
              const c = existing ?? appStore.createCollection(name);
              const already = c.designIds.includes(collectionTarget.id);
              appStore.addToCollection(c.id, collectionTarget.id);
              setNewCollectionName('');
              toast({
                title: !existed ? 'Collection created' : already ? 'Already in collection' : 'Added to collection',
                body: c.name,
                tone: 'success',
              });
            }}
          >
            Create
          </Button>
        </div>
      </Modal>

      {/* Open on display modal */}
      <Modal
        open={!!displayTarget}
        title={`Open “${displayTarget?.name ?? ''}” on a display`}
        onClose={() => setDisplayTarget(null)}
        footer={
          <>
            <Button onClick={() => setDisplayTarget(null)}>Cancel</Button>
            <Button variant="primary" icon="play" onClick={openOnDisplay}>Open</Button>
          </>
        }
      >
        <div className="open-display-form">
          <div className="od-field">
            <span className="od-label">Display</span>
            <Select
              ariaLabel="Target display"
              value={displayKey}
              onChange={setDisplayKey}
              options={[
                { value: '', label: 'Auto (assigned display or primary)' },
                ...monitors.map((m) => ({ value: monitorKey(m), label: `${m.name} · ${m.width}×${m.height}` })),
              ]}
            />
          </div>
          <div className="od-field">
            <span className="od-label">Clock tone</span>
            <Segmented
              full
              ariaLabel="Clock tone for this window"
              value={displayTone}
              onChange={(v) => setDisplayTone(v as 'auto' | 'dark' | 'light')}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
            />
          </div>
          <div className="setting-row" style={{ padding: '0.3rem 0' }}>
            <div className="setting-row-text">
              <div className="setting-row-label">Always on top</div>
              <div className="setting-row-desc">Keep this clock window above other windows.</div>
            </div>
            <Toggle checked={displayTop} onChange={setDisplayTop} label="Always on top" />
          </div>
          <div className="setting-row" style={{ padding: '0.3rem 0' }}>
            <div className="setting-row-text">
              <div className="setting-row-label">Save as clock window</div>
              <div className="setting-row-desc">Reopen this design on this display at launch and from Settings.</div>
            </div>
            <Toggle checked={displaySave} onChange={setDisplaySave} label="Save as clock window" />
          </div>
          <p className="od-note">
            {isDesktop()
              ? 'Opens a new independent borderless clock window on the chosen display. You can open several at once.'
              : 'In the browser the clock opens in this window. Virtual displays show a preview label. Real windows open in the Windows app.'}
          </p>
        </div>
      </Modal>

      {/* Export set modal */}
      <Modal
        open={exportOpen}
        title="Export designs"
        onClose={() => setExportOpen(false)}
        footer={
          <>
            <Button onClick={() => setExportOpen(false)}>Cancel</Button>
            <Button variant="primary" icon="download" disabled={exportBusy || exportSelected.length === 0} onClick={() => void exportSet()}>
              {exportBusy ? 'Preparing…' : `Export ${exportSelected.length} ${exportSelected.length === 1 ? 'design' : 'designs'}`}
            </Button>
          </>
        }
      >
        <p style={{ marginTop: 0 }}>
          One portable JSON file with the chosen designs and the video files they use. Import it from the Library on another machine. Built-in presets travel as copies.
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
          <Button size="sm" variant="ghost" onClick={() => setExportSelected(app.designs.map((d) => d.id))}>Select all</Button>
          <Button size="sm" variant="ghost" onClick={() => setExportSelected(app.designs.filter((d) => d.origin !== 'builtin').map((d) => d.id))}>Only my designs</Button>
          <Button size="sm" variant="ghost" onClick={() => setExportSelected([])}>Clear</Button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', maxHeight: '18rem', overflowY: 'auto' }}>
          {app.designs.map((d) => {
            const on = exportSelected.includes(d.id);
            return (
              <div key={d.id} className="setting-row" style={{ padding: '0.35rem 0' }}>
                <div className="setting-row-text">
                  <div className="setting-row-label">{d.name}</div>
                  <div className="setting-row-desc">{d.origin === 'builtin' ? 'Built-in preset' : d.origin === 'imported' ? 'Imported design' : 'Custom design'} · {d.elements.length} {d.elements.length === 1 ? 'element' : 'elements'}</div>
                </div>
                <Toggle checked={on} onChange={(v) => setExportSelected((cur) => (v ? [...cur, d.id] : cur.filter((id) => id !== d.id)))} label={`Include ${d.name}`} />
              </div>
            );
          })}
        </div>
        <p className="od-note" style={{ marginBottom: 0 }}>
          Your library holds {app.designs.filter((d) => d.origin !== 'builtin').length} of 200 custom designs. Imports that would pass 200 are refused with a clear message; nothing is dropped silently.
        </p>
      </Modal>

      {/* Import preview modal */}
      <ImportPreviewModal
        plan={importPlan}
        choices={importChoices}
        onChoice={(index, choice) => setImportChoices((cur) => ({ ...cur, [index]: choice }))}
        onCancel={() => { if (!importBusy) { setImportPlan(null); setPendingImportText(null); setImportChoices({}); } }}
        onConfirm={() => void confirmImport()}
        busy={importBusy}
      />

      {/* Rename collection modal */}
      <Modal
        open={!!renameCollectionTarget}
        title="Rename collection"
        onClose={() => setRenameCollectionTarget(null)}
        footer={
          <>
            <Button onClick={() => setRenameCollectionTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (renameCollectionTarget && appStore.renameCollection(renameCollectionTarget.id, renameCollectionValue)) setRenameCollectionTarget(null);
                else toast({ title: 'That name is already used', body: 'Choose a different collection name.', tone: 'warn' });
              }}
            >
              Rename
            </Button>
          </>
        }
      >
        <TextInput value={renameCollectionValue} onChange={setRenameCollectionValue} maxLength={60} autoFocus ariaLabel="Collection name" />
      </Modal>

      {/* New collection modal */}
      <Modal
        open={newCollectionOpen}
        title="New collection"
        onClose={() => setNewCollectionOpen(false)}
        footer={
          <>
            <Button onClick={() => setNewCollectionOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const name = newCollectionName.trim();
                if (!name) return;
                if (app.collections.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
                  toast({ title: 'That name is already used', body: 'Choose a different collection name.', tone: 'warn' });
                  return;
                }
                const c = appStore.createCollection(name);
                setNewCollectionOpen(false);
                setCollectionId(c.id);
              }}
            >
              Create collection
            </Button>
          </>
        }
      >
        <TextInput value={newCollectionName} onChange={setNewCollectionName} placeholder="e.g. Living room, Focus, Night" maxLength={60} autoFocus ariaLabel="Collection name" />
      </Modal>
    </>
  );
}
