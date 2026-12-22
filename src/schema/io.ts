import { SCHEMA_VERSION } from './types';
import type { Design } from './types';
import { validateDesign } from './validate';

export const APP_SIGNATURE = 'fullscreen-clock';

export interface DesignExport {
  app: typeof APP_SIGNATURE;
  kind: 'design';
  schemaVersion: number;
  exportedAt: string;
  design: Design;
}

export interface BundleExport {
  app: typeof APP_SIGNATURE;
  kind: 'bundle';
  schemaVersion: number;
  exportedAt: string;
  designs: Design[];
  alarms?: unknown[];
  collections?: unknown[];
  settings?: unknown;
}

/** Import never executes code: it is strictly JSON.parse + schema validation. */
export function parseJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof text !== 'string') return { ok: false, error: 'File is empty.' };
  if (text.length > 8_000_000) return { ok: false, error: 'File is too large (max 8 MB).' };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, error: 'This is not valid JSON.' };
  }
}

export type ImportResult =
  | { ok: true; kind: 'design'; designs: Design[]; warnings: string[] }
  | { ok: true; kind: 'bundle'; designs: Design[]; bundle: BundleExport; warnings: string[] }
  | { ok: false; error: string; warnings: string[] };

export function importDesignText(text: string): ImportResult {
  const parsed = parseJson(text);
  if (!parsed.ok) return { ok: false, error: parsed.error, warnings: [] };
  const value = parsed.value;
  if (typeof value !== 'object' || value === null) return { ok: false, error: 'File does not contain a design.', warnings: [] };
  const obj = value as Record<string, unknown>;
  if (obj.kind === 'bundle' || Array.isArray(obj.designs)) {
    const bundle = value as BundleExport;
    const list = Array.isArray(bundle.designs) ? bundle.designs : [];
    const designs: Design[] = [];
    const warnings: string[] = [];
    list.slice(0, 200).forEach((d, i) => {
      const res = validateDesign(d);
      if (res.ok && res.design) {
        res.design.origin = 'imported';
        designs.push(res.design);
      } else warnings.push(`Design ${i + 1}: ${res.errors.join(' ')}`);
      warnings.push(...res.warnings);
    });
    if (designs.length === 0) return { ok: false, error: 'No valid designs found in this bundle.', warnings };
    return { ok: true, kind: 'bundle', designs, bundle: { ...bundle, designs }, warnings };
  }
  const candidate = obj.kind === 'design' && obj.design ? obj.design : value;
  const res = validateDesign(candidate);
  if (!res.ok || !res.design) return { ok: false, error: res.errors.join(' ') || 'Invalid design file.', warnings: res.warnings };
  const design = res.design;
  design.origin = 'imported';
  // Imported designs get a fresh id when they collide; the store decides about collisions.
  return { ok: true, kind: 'design', designs: [design], warnings: res.warnings };
}

export function exportDesign(design: Design): string {
  const payload: DesignExport = {
    app: APP_SIGNATURE,
    kind: 'design',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    design,
  };
  return JSON.stringify(payload, null, 2);
}

export function exportBundle(bundle: Omit<BundleExport, 'app' | 'kind' | 'schemaVersion' | 'exportedAt'>): string {
  const payload: BundleExport = {
    app: APP_SIGNATURE,
    kind: 'bundle',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    ...bundle,
  };
  return JSON.stringify(payload, null, 2);
}

export function safeFileName(name: string, ext: string): string {
  const base = name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'design';
  return `${base}.${ext}`;
}

export function downloadText(filename: string, text: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
