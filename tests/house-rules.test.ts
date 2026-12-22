import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Internal hosting host names are split so this file never contains them literally.
const FORBIDDEN = new RegExp([['free', 'buff'].join(''), ['agent', '37'].join('')].join('|'), 'i');
const SCAN_DIRS = ['src', 'docs', 'engineering', 'marketplace', 'public', 'src-tauri', 'tests', 'worker', '.github'];
const SCAN_FILES = ['README.md', 'CHANGELOG.md', 'index.html', 'package.json', 'vite.config.ts', 'tsconfig.json', 'deploy.json'];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'target', 'screenshots']);

function walk(dir: string, out: string[] = []): string[] {
  let entries: ReturnType<typeof readdirSync>;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walk(join(dir, e.name), out);
    } else if (e.isFile()) {
      out.push(join(dir, e.name));
    }
  }
  return out;
}

describe('house rule: no internal hosting hostnames in the repository', () => {
  it('no file mentions an internal hosting host name; the only public site is the GitHub Pages address', () => {
    const files: string[] = [];
    for (const d of SCAN_DIRS) walk(join(root, d), files);
    for (const f of SCAN_FILES) {
      try {
        readFileSync(join(root, f), 'utf8');
        files.push(join(root, f));
      } catch {
        /* optional file */
      }
    }
    const hits: string[] = [];
    for (const file of files) {
      if (/\.(png|jpe?g|gif|webp|svg|ico|woff2?|ttf|zip|gz)$/i.test(file)) continue;
      const text = readFileSync(file, 'utf8');
      if (FORBIDDEN.test(text)) hits.push(file.slice(root.length + 1));
    }
    expect(hits).toEqual([]);
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    expect(readme).toContain('https://nom-nom-hub.github.io/fullscreen-clock/');
  });
});
