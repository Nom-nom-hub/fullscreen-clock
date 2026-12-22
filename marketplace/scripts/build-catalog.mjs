#!/usr/bin/env node
/**
 * Build marketplace/catalog.json from the submissions folder.
 * Runs after validation; refuses to write a catalog when any submission is invalid.
 * Deterministic: when the item list does not change, the existing catalog file is left untouched.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { validateAll, CATALOG_PATH, DEFAULT_UPDATED_AT, SUBMISSIONS_DIR } from './lib.mjs';

const { errors, results } = validateAll();
if (errors.length) {
  for (const e of errors) console.error(e);
  console.error('Catalog not written: fix the submission errors first.');
  process.exit(1);
}

const items = results
  .map(({ pkg }) => ({
    id: pkg.id,
    kind: pkg.kind,
    name: pkg.name,
    version: pkg.version,
    author: pkg.author,
    description: pkg.description,
    tags: Array.isArray(pkg.tags) ? pkg.tags.slice(0, 8) : [],
    license: pkg.license,
    path: `submissions/${pkg.kind === 'design' ? 'designs' : 'plugins'}/${pkg.id}.json`,
    updatedAt: pkg.updatedAt || DEFAULT_UPDATED_AT,
  }))
  .sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind.localeCompare(b.kind)));

let previous = null;
if (existsSync(CATALOG_PATH)) {
  try { previous = JSON.parse(readFileSync(CATALOG_PATH, 'utf8')); } catch { previous = null; }
}

if (previous && Array.isArray(previous.items) && JSON.stringify(previous.items) === JSON.stringify(items) && previous.schemaVersion === 1) {
  console.log(`catalog: ${items.length} item(s) (unchanged)`);
  process.exit(0);
}

const catalog = {
  schemaVersion: 1,
  name: 'Fullscreen Clock Official Marketplace',
  description: 'Designs, widgets, components and shader plugins for Fullscreen Clock. Every item is validated by GitHub Actions before it appears here.',
  generatedAt: new Date().toISOString(),
  items,
};
writeFileSync(CATALOG_PATH, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
console.log(`catalog: ${items.length} item(s) written to ${CATALOG_PATH.replace(process.cwd() + '/', '')} (from ${SUBMISSIONS_DIR.replace(process.cwd() + '/', '')})`);
