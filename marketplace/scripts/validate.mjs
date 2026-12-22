#!/usr/bin/env node
/**
 * Validate marketplace submissions.
 *
 * Usage:
 *   node marketplace/scripts/validate.mjs --all
 *   node marketplace/scripts/validate.mjs marketplace/submissions/designs/aurora-grid.json ...
 *
 * With no arguments the whole submissions folder is validated (same as --all).
 * File arguments outside marketplace/submissions/ are ignored, so the command
 * can be given `git diff --name-only` output directly.
 */
import { existsSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';
import { REPO_ROOT, SUBMISSIONS_DIR, validateAll, validateFile, listSubmissionFiles } from './lib.mjs';

const args = process.argv.slice(2).filter((a) => a !== '--all');

if (args.length === 0) {
  const { errors, results } = validateAll();
  if (errors.length) {
    for (const e of errors) console.error(e);
    console.error(`FAILED: ${errors.length} error(s) in ${results.length} submission(s)`);
    process.exit(1);
  }
  console.log(`OK: ${results.length} submission(s) valid`);
  process.exit(0);
}

// Explicit file list (for example changed files from a pull request).
const subPrefix = SUBMISSIONS_DIR.split(sep).join('/');
const files = [];
for (const arg of args) {
  const abs = resolve(REPO_ROOT, arg);
  const rel = relative(REPO_ROOT, abs).split(sep).join('/');
  if (!rel.startsWith('marketplace/submissions/')) continue;
  if (!abs.startsWith(resolve(REPO_ROOT, subPrefix))) continue;
  if (!rel.toLowerCase().endsWith('.json')) continue;
  if (!existsSync(abs)) {
    console.log(`skip (removed): ${rel}`);
    continue;
  }
  files.push(abs);
}

if (files.length === 0) {
  console.log('No submission files changed.');
  process.exit(0);
}

const errors = [];
let valid = 0;
for (const f of files) {
  const r = validateFile(f);
  if (r.errors.length) for (const e of r.errors) errors.push(`${r.file}: ${e}`);
  else valid++;
}
// Cross-file id uniqueness needs the full set, not only the changed files.
if (errors.length === 0) {
  const all = validateAll();
  for (const e of all.errors) {
    if (/duplicate id/.test(e)) errors.push(e);
  }
}
if (errors.length) {
  for (const e of errors) console.error(e);
  console.error(`FAILED: ${errors.length} error(s) in ${files.length} submission(s)`);
  process.exit(1);
}
console.log(`OK: ${valid} submission(s) valid`);
if (listSubmissionFiles().length === 0) console.log('note: no submissions exist yet');
