import { beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { AppStore } from '../src/store/appStore';
import { createDesign, createElement } from '../src/schema/defaults';
import { exportDesign, importDesignText, MAX_PORTABLE_FILE_BYTES } from '../src/schema/io';
import {
  APP_VERSION,
  SCHEMA_VERSION,
  SHARE_FORMAT_VERSION,
  canonicalJson,
  checkShareEnvelope,
  checksumForEnvelope,
  exportShareDesign,
  shareFileName,
  sha256Hex,
} from '../src/schema/share';
import type { Design } from '../src/schema/types';
import {
  exportPortableShareCollection,
  exportPortableShareDesign,
  exportPortableSharePlaylist,
  importPortableText,
  planPortableImport,
} from '../src/services/portable';
import { copyDesignAsText, isFscFileName, readClipboardText, type ClipboardLike } from '../src/services/shareActions';
import { fscFileError, normalizeFscOpenRequest, PendingFscQueue, startPendingFscHandshake } from '../src/services/shareOpen';
import {
  buildMarketplacePackage,
  createDesignPreviewPng,
  defaultMarketplaceMeta,
  isPngBase64,
  validateMarketplaceDesignPackage,
} from '../src/services/marketplacePackage';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() {
    return mem.size;
  },
} as Storage;

async function freshStore(): Promise<AppStore> {
  mem.clear();
  const s = new AppStore();
  await s.init();
  return s;
}

function makeDesign(name: string): Design {
  const d = createDesign(name);
  d.origin = 'user';
  d.description = `Test design ${name}`;
  // A marketplace submission needs at least one element; give blank test designs a clock.
  if (d.elements.length === 0) d.elements.push(createElement('digital-clock'));
  return d;
}

function parseEnvelope(text: string): Record<string, unknown> {
  return JSON.parse(text) as Record<string, unknown>;
}

/** importDesignText reports errors as values; this helper turns that into the plain message. */
function importError(text: string, requireShare = true): string {
  const res = importDesignText(text, { requireShare });
  expect(res.ok).toBe(false);
  return res.ok ? '' : res.error;
}

/** Re-seal an envelope after a test changes a field, so only the intended check fails. */
function reseal(env: Record<string, unknown>): string {
  const without: Record<string, unknown> = {};
  for (const key of Object.keys(env)) if (key !== 'checksum') without[key] = env[key];
  return JSON.stringify({ ...without, checksum: checksumForEnvelope(without) }, null, 2);
}

beforeEach(() => {
  mem.clear();
});

describe('1.11.0 .fsc envelope and checksum', () => {
  it('uses a real SHA-256 and canonical JSON', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3] } })).toBe('{"a":{"c":[3],"d":2},"b":1}');
  });

  it('seals a design share with app version, schema version, format version and checksum', async () => {
    const d = makeDesign('Share Envelope Design');
    const res = await exportPortableShareDesign(d, []);
    expect(res.name).toBe(shareFileName(d.name));
    expect(res.name.endsWith('.fsc')).toBe(true);
    const env = parseEnvelope(res.text);
    expect(env.app).toBe('fullscreen-clock');
    expect(env.format).toBe('fsc');
    expect(env.formatVersion).toBe(SHARE_FORMAT_VERSION);
    expect(env.appVersion).toBe(APP_VERSION);
    expect(APP_VERSION).toBe('1.13.0');
    expect(env.schemaVersion).toBe(SCHEMA_VERSION);
    expect(env.kind).toBe('design');
    expect(env.name).toBe(d.name);
    expect(env.formatPolicy).toBe('preserve');
    expect(String(env.checksum)).toMatch(/^sha256:[0-9a-f]{64}$/);
    const check = checkShareEnvelope(env);
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(check.info?.kind).toBe('design');
      expect(check.info?.appVersion).toBe('1.13.0');
      expect(check.info?.schemaVersion).toBe(2);
    }
  });

  it('rejects a changed file (checksum mismatch) and a missing checksum', async () => {
    const d = makeDesign('Tamper Target');
    const res = await exportPortableShareDesign(d, []);
    const tampered = parseEnvelope(res.text);
    (tampered.design as Record<string, unknown>).name = 'Tampered Name';
    expect(() => planPortableImport(JSON.stringify(tampered), new AppStore(), { requireShare: true })).toThrow(/checksum mismatch/i);
    const missing = parseEnvelope(res.text);
    delete missing.checksum;
    expect(importError(JSON.stringify(missing))).toMatch(/checksum is missing/i);
    expect(importDesignText(res.text, { requireShare: true }).ok).toBe(true);
  });

  it('tolerates unknown fields when the checksum is valid', async () => {
    const d = makeDesign('Future Compatible');
    const res = await exportPortableShareDesign(d, []);
    const env = parseEnvelope(res.text);
    env.futureEnvelopeField = { note: 'ignore me' };
    (env.design as Record<string, unknown>).futureDesignField = 'ignore me too';
    const text = reseal(env);
    const target = await freshStore();
    const outcome = await importPortableText(text, target, { requireShare: true });
    expect(outcome.importedCount).toBe(1);
    expect(outcome.added[0].name).toBe('Future Compatible');
    expect((outcome.added[0] as unknown as Record<string, unknown>).futureDesignField).toBeUndefined();
  });

  it('refuses newer share format and newer schema versions with plain messages', async () => {
    const d = makeDesign('Newer Target');
    const base = parseEnvelope((await exportPortableShareDesign(d, [])).text);
    const newerFormat = reseal({ ...base, formatVersion: SHARE_FORMAT_VERSION + 1 });
    expect(importError(newerFormat)).toMatch(/newer share format/i);
    const newerSchema = reseal({ ...base, schemaVersion: SCHEMA_VERSION + 1 });
    expect(importError(newerSchema)).toMatch(new RegExp(`schema version ${SCHEMA_VERSION + 1}`));
    const check = checkShareEnvelope(parseEnvelope(newerSchema));
    expect(check.ok).toBe(false);
  });

  it('accepts older plain JSON exports without a share envelope', async () => {
    const d = makeDesign('Legacy JSON Design');
    const legacy = exportDesign(d, []);
    expect(importDesignText(legacy).ok).toBe(true);
    expect(importError(legacy)).toMatch(/not a Fullscreen Clock \.fsc share file/i);
  });

  it('gives plain errors for foreign, damaged and incomplete files', async () => {
    const d = makeDesign('Plain Error Design');
    const base = parseEnvelope((await exportPortableShareDesign(d, [])).text);

    expect(importError('{ not json')).toMatch(/valid JSON/i);
    expect(importError(JSON.stringify({ app: 'some-other-app', format: 'fsc', formatVersion: 1, checksum: 'sha256:' + '0'.repeat(64) }))).toMatch(/not a Fullscreen Clock \.fsc share file/i);
    expect(importError(JSON.stringify({ hello: 'world' }))).toMatch(/not a Fullscreen Clock \.fsc share file/i);
    expect(importError(reseal({ ...base, kind: 'mystery' }))).toMatch(/Unsupported \.fsc share type/i);
    expect(importError(reseal({ ...base, name: '' }))).toMatch(/name is missing/i);
    expect(importError(reseal({ ...base, kind: 'design', design: undefined }))).toMatch(/no design in it/i);
    const playlistShare = parseEnvelope(JSON.stringify({
      ...base,
      kind: 'playlist',
      playlist: { name: 'Bad', shape: 'sideways', rotateMinutes: 5, dayWindows: [], designIds: [] },
      designs: [d],
      design: undefined,
    }));
    expect(importError(reseal(playlistShare))).toMatch(/invalid playlist shape/i);
    expect(importError(reseal({ ...base, kind: 'playlist', playlist: { name: 'Bad', shape: 'rotate', rotateMinutes: 7, dayWindows: [], designIds: [] }, designs: [d] }))).toMatch(/invalid rotation interval/i);
  });
});

describe('1.11.0 share round-trips', () => {
  it('round-trips one design through export, plan and import', async () => {
    const source = await freshStore();
    const added = source.importDesigns([makeDesign('Round Trip Design')])[0];
    const res = await exportPortableShareDesign(added, []);
    const target = await freshStore();
    const plan = planPortableImport(res.text, target, { requireShare: true });
    expect(plan.shareKind).toBe('design');
    expect(plan.shareName).toBe('Round Trip Design');
    expect(plan.newCount).toBe(1);
    expect(plan.previewDesigns?.[0].name).toBe('Round Trip Design');
    const outcome = await importPortableText(res.text, target, { requireShare: true, choices: {} });
    expect(outcome.shareKind).toBe('design');
    expect(outcome.importedCount).toBe(1);
    expect(outcome.added[0].name).toBe('Round Trip Design');
    expect(target.state.designs.filter((d) => d.origin !== 'builtin').map((d) => d.name)).toContain('Round Trip Design');
  });

  it('round-trips a collection with its design order', async () => {
    const source = await freshStore();
    const [a, b] = source.importDesigns([makeDesign('Collection Design A'), makeDesign('Collection Design B')]);
    const col = { id: 'col-test', name: 'Evening Set', designIds: [b.id, a.id], createdAt: new Date().toISOString() };
    const res = await exportPortableShareCollection(col, [a, b]);
    const env = parseEnvelope(res.text);
    expect(env.kind).toBe('collection');
    expect((env.collection as { name: string }).name).toBe('Evening Set');
    const target = await freshStore();
    const plan = planPortableImport(res.text, target, { requireShare: true });
    expect(plan.shareKind).toBe('collection');
    expect(plan.collectionCount).toBe(1);
    expect(plan.previewDesigns?.map((d) => d.name)).toEqual(['Collection Design B', 'Collection Design A']);
    const outcome = await importPortableText(res.text, target, { requireShare: true });
    expect(outcome.importedCount).toBe(2);
    expect(outcome.collections).toBe(1);
    const importedCol = target.state.collections.find((c) => c.name === 'Evening Set');
    expect(importedCol).toBeTruthy();
    const importedNames = importedCol!.designIds.map((id) => target.state.designs.find((d) => d.id === id)?.name);
    expect(importedNames).toEqual(['Collection Design B', 'Collection Design A']);
  });

  it('round-trips a monitor playlist with shape, rotation, order and day windows', async () => {
    const source = await freshStore();
    const [a, b] = source.importDesigns([makeDesign('Playlist Design A'), makeDesign('Playlist Design B')]);
    const p = source.createPlaylist('Evening Rotation');
    source.addDesignToPlaylist(p.id, a.id);
    source.addDesignToPlaylist(p.id, b.id);
    source.updatePlaylist(p.id, { shape: 'day', rotateMinutes: 15 });
    source.setPlaylistDayWindow(p.id, a.id, '08:00', '18:00');
    source.setPlaylistDayWindow(p.id, b.id, '18:00', '00:00');
    const playlist = source.state.playlists.find((x) => x.id === p.id)!;
    const res = await exportPortableSharePlaylist(playlist, source.state.designs);
    const env = parseEnvelope(res.text);
    expect(env.kind).toBe('playlist');
    expect((env.playlist as { shape: string }).shape).toBe('day');
    const target = await freshStore();
    const plan = planPortableImport(res.text, target, { requireShare: true });
    expect(plan.shareKind).toBe('playlist');
    expect(plan.playlist?.name).toBe('Evening Rotation');
    const outcome = await importPortableText(res.text, target, { requireShare: true });
    expect(outcome.importedCount).toBe(2);
    expect(outcome.playlistName).toBe('Evening Rotation');
    const imported = target.state.playlists.find((x) => x.name === 'Evening Rotation');
    expect(imported).toBeTruthy();
    expect(imported!.shape).toBe('day');
    expect(imported!.rotateMinutes).toBe(15);
    expect(imported!.designIds.length).toBe(2);
    expect(imported!.designIds.map((id) => target.state.designs.find((d) => d.id === id)?.name)).toEqual(['Playlist Design A', 'Playlist Design B']);
    const firstWindow = imported!.dayWindows.find((w) => w.designId === imported!.designIds[0]);
    const secondWindow = imported!.dayWindows.find((w) => w.designId === imported!.designIds[1]);
    expect(firstWindow).toMatchObject({ start: '08:00', end: '18:00' });
    expect(secondWindow).toMatchObject({ start: '18:00', end: '00:00' });
    // Existing playlists in the target keep working and a same-name import gets a separate copy.
    const secondOutcome = await importPortableText(res.text, target, { requireShare: true });
    expect(secondOutcome.playlistName).toBeTruthy();
    expect(secondOutcome.playlistName).not.toBe('Evening Rotation');
    expect(target.state.playlists.filter((x) => x.name === 'Evening Rotation').length).toBe(1);
  });

  it('refuses an empty collection or empty playlist share at export time', async () => {
    const source = await freshStore();
    const emptyCol = { id: 'c', name: 'Empty', designIds: [], createdAt: new Date().toISOString() };
    await expect(exportPortableShareCollection(emptyCol, source.state.designs)).rejects.toThrow(/no designs to share/i);
    const p = source.createPlaylist('Empty Playlist');
    await expect(exportPortableSharePlaylist(p, source.state.designs)).rejects.toThrow(/no designs to share/i);
  });
});

describe('1.11.0 clipboard round-trip', () => {
  function memoryClipboard(): ClipboardLike & { value: string } {
    return {
      value: '',
      async writeText(text: string) { this.value = text; },
      async readText() { return this.value; },
    };
  }

  it('copies a design as .fsc text and pastes it back into another library', async () => {
    const source = await freshStore();
    const added = source.importDesigns([makeDesign('Clipboard Design')])[0];
    const clip = memoryClipboard();
    const copied = await copyDesignAsText(added, { clipboard: clip, collections: [] });
    expect(copied.name).toBe(shareFileName('Clipboard Design'));
    expect(clip.value).toContain('"format": "fsc"');
    const text = await readClipboardText({ clipboard: clip });
    expect(text).toBe(clip.value);
    const target = await freshStore();
    const plan = planPortableImport(text, target, { requireShare: true });
    expect(plan.shareKind).toBe('design');
    const outcome = await importPortableText(text, target, { requireShare: true });
    expect(outcome.importedCount).toBe(1);
    expect(outcome.added[0].name).toBe('Clipboard Design');
  });

  it('shows plain errors when the clipboard is blocked or empty', async () => {
    const blocked: ClipboardLike = {
      async writeText() { throw new Error('denied'); },
      async readText() { throw new Error('denied'); },
    };
    const d = makeDesign('Blocked Clipboard');
    await expect(copyDesignAsText(d, { clipboard: blocked, collections: [] })).rejects.toThrow(/Clipboard access was blocked/i);
    await expect(readClipboardText({ clipboard: blocked })).rejects.toThrow(/Clipboard access was blocked/i);
    const empty: ClipboardLike = { async writeText() {}, async readText() { return '   '; } };
    await expect(readClipboardText({ clipboard: empty })).rejects.toThrow(/clipboard is empty/i);
  });
});

describe('1.11.0 marketplace package', () => {
  it('builds the existing submission layout and passes the real marketplace validator', async () => {
    const d = makeDesign('Rel111 Catalog Preview');
    const meta = { ...defaultMarketplaceMeta(d), id: 'rel111-catalog-preview', author: 'Teck', description: 'A test design for the 1.11.0 package validator.', tags: ['minimal', 'test'] };
    const built = buildMarketplacePackage(d, meta);
    expect(built.fileName).toBe('rel111-catalog-preview.json');
    expect(built.catalogEntry.path).toBe('submissions/designs/rel111-catalog-preview.json');
    expect(built.catalogEntry.id).toBe('rel111-catalog-preview');
    expect(built.validation.errors).toEqual([]);
    expect(built.validation.ok).toBe(true);
    expect(built.packageObject.kind).toBe('design');
    expect((built.packageObject.design as Design).origin).toBe('imported');
    expect((built.packageObject.design as Design).id).toBe('rel111-catalog-preview');
    expect((built.packageObject.design as Design).presetKey).toBeUndefined();

    // Run the repository's real validator in a child process on the generated text.
    const payload = JSON.stringify([{ text: built.packageText, file: built.fileName }]);
    const script = `
      import { validateSubmissionText } from './marketplace/scripts/lib.mjs';
      const [{ text, file }] = JSON.parse(${JSON.stringify(payload)});
      const res = validateSubmissionText(text, 'marketplace/submissions/designs/' + file);
      console.log(JSON.stringify(res.errors));
    `;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
    expect(JSON.parse(out.trim().split('\n').pop()!)).toEqual([]);
    expect(validateMarketplaceDesignPackage(built.packageText, { fileName: built.fileName, dirName: 'designs' }).ok).toBe(true);
  });

  it('rejects built-in preset names, bad ids, bad semver and catalog id collisions', () => {
    const d = makeDesign('Minimal');
    const base = { ...defaultMarketplaceMeta(d), id: 'rel111-built-in-name-test' };
    const builtIn = buildMarketplacePackage(d, base, []);
    expect(builtIn.validation.ok).toBe(false);
    expect(builtIn.validation.errors.join(' ')).toMatch(/built-in preset name/i);

    const badId = buildMarketplacePackage(d, { ...base, id: 'Bad ID!' }, []);
    expect(badId.validation.errors.join(' ')).toMatch(/id must match/i);

    const badVersion = buildMarketplacePackage(d, { ...base, version: '1.0' }, []);
    expect(badVersion.validation.errors.join(' ')).toMatch(/semver/i);

    const clash = buildMarketplacePackage(makeDesign('Some Other Name'), { ...base, name: 'Some Other Name', id: 'rel111-clash-test' }, [{ id: 'rel111-clash-test', name: 'Existing Design', kind: 'design' }]);
    expect(clash.validation.ok).toBe(false);
    expect(clash.validation.errors.join(' ')).toMatch(/duplicate id/i);

    const hostile = buildMarketplacePackage(makeDesign('Hostile Name'), { ...base, name: 'Safe', id: 'rel111-hostile-test', description: '<script>alert(1)</script>' }, []);
    expect(hostile.validation.ok).toBe(false);
    expect(hostile.validation.errors.join(' ')).toMatch(/script/i);
  });

  it('creates a PNG preview or a valid 1x1 fallback without a DOM canvas', async () => {
    const d = makeDesign('Preview Image Design');
    const preview = createDesignPreviewPng(d);
    expect(isPngBase64(preview.base64)).toBe(true);
    expect(preview.base64.length).toBeGreaterThan(20);
    // In Node there is no document, so the fallback PNG is used; it must still be a valid PNG.
    expect(preview.width).toBeGreaterThanOrEqual(1);
    expect(preview.height).toBeGreaterThanOrEqual(1);
  });
});

describe('1.11.0 file open helpers', () => {
  it('checks file names and sizes with plain messages', () => {
    expect(isFscFileName('Night.fsc')).toBe(true);
    expect(isFscFileName('NIGHT.FSC')).toBe(true);
    expect(isFscFileName('Night.json')).toBe(false);
    expect(isFscFileName('fsc')).toBe(false);
    expect(fscFileError('Night.fsc', 100)).toBeNull();
    expect(fscFileError('Night.json', 100)).toMatch(/not a \.fsc share file/i);
    expect(fscFileError('Night.fsc', 0)).toMatch(/empty/i);
    expect(fscFileError('Night.fsc', MAX_PORTABLE_FILE_BYTES + 1)).toMatch(/too large.*72 MB/i);
  });

  it('normalizes Windows paths and keeps only the newest queued request', () => {
    expect(normalizeFscOpenRequest('C:\\Users\\Teck\\Night.fsc')).toEqual({ path: 'C:\\Users\\Teck\\Night.fsc', seq: 0 });
    expect(normalizeFscOpenRequest({ path: 'C:\\Users\\Teck\\Night.fsc', seq: 4.9 })).toEqual({ path: 'C:\\Users\\Teck\\Night.fsc', seq: 4 });
    expect(normalizeFscOpenRequest({ path: '   ', seq: 1 })).toBeNull();
    expect(normalizeFscOpenRequest(null)).toBeNull();
    const q = new PendingFscQueue();
    expect(q.accept({ path: 'a.fsc', seq: 2 })).toBe(true);
    expect(q.accept({ path: 'old.fsc', seq: 1 })).toBe(false);
    expect(q.peek()?.path).toBe('a.fsc');
    expect(q.accept({ path: 'new.fsc', seq: 3 })).toBe(true);
    expect(q.take()).toEqual({ path: 'new.fsc', seq: 3 });
    expect(q.peek()).toBeNull();
    expect(q.accept({ path: 'legacy.fsc', seq: 0 })).toBe(true);
    expect(q.accept({ path: 'second-legacy.fsc', seq: 0 })).toBe(false);
  });

  it('delivers live .fsc events, clears the shell slot, and takes startup requests', async () => {
    const queue = new PendingFscQueue();
    const cleared: (number | undefined)[] = [];
    let liveHandler: ((payload: unknown) => void) | null = null;
    const onQueueChanged = vi.fn();
    let stored: unknown = { path: 'C:\\Launch\\Startup.fsc', seq: 5 };
    const handshake = await startPendingFscHandshake({
      queue,
      listen: async (handler) => {
        liveHandler = handler;
        return () => { liveHandler = null; };
      },
      take: async () => {
        const value = stored;
        stored = null;
        return value;
      },
      clear: async (seq) => { cleared.push(seq); },
      onQueueChanged,
      isCancelled: () => false,
    });
    // Startup take arrives after the live listener is ready.
    await vi.waitFor(() => expect(onQueueChanged).toHaveBeenCalled());
    expect(queue.take()).toEqual({ path: 'C:\\Launch\\Startup.fsc', seq: 5 });

    // Second-instance live event while the app is running.
    liveHandler!({ path: 'C:\\Users\\Teck\\Second.fsc', seq: 6 });
    expect(cleared).toEqual([6]);
    expect(queue.take()).toEqual({ path: 'C:\\Users\\Teck\\Second.fsc', seq: 6 });

    // A malformed live payload is ignored without clearing a valid newer path.
    liveHandler!({ path: '' });
    expect(queue.peek()).toBeNull();
    handshake.stop();
    expect(liveHandler).toBeNull();
  });
});
