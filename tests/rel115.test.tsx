import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Help } from '../src/help/Help';
import { HELP_DOCS_BASE, HELP_REPO_URL, isAllowedExternalLink, openExternalLink } from '../src/services/externalLink';

vi.mock('@tauri-apps/plugin-opener', () => ({
  openUrl: vi.fn(async () => undefined),
}));

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const openUrlMock = vi.mocked(openUrl);
const globals = globalThis as unknown as { window?: unknown };

afterEach(() => {
  delete globals.window;
  openUrlMock.mockClear();
});

function setWindow(value: Record<string, unknown> | undefined) {
  if (value === undefined) delete globals.window;
  else globals.window = value;
}

function helpUrls(): string[] {
  const html = renderToStaticMarkup(<Help />);
  const tags = html.match(/<a\b[^>]*class="help-link"[^>]*>/g) ?? [];
  return tags.map((tag) => /href="([^"]+)"/.exec(tag)?.[1] ?? '');
}

function srcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...srcFiles(full));
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe('1.14.1 outbound links', () => {
  it('Help links are normal anchors with the exact https guide URLs', () => {
    const html = renderToStaticMarkup(<Help />);
    const urls = helpUrls();
    expect(urls).toEqual([
      `${HELP_DOCS_BASE}docs/CREATIVE.md`,
      `${HELP_DOCS_BASE}docs/ALWAYS-ON.md`,
      `${HELP_DOCS_BASE}docs/DISPLAYS.md`,
      `${HELP_DOCS_BASE}docs/PLAYLISTS.md`,
      `${HELP_DOCS_BASE}docs/BACKUPS.md`,
      `${HELP_DOCS_BASE}docs/HELP.md`,
    ]);
    for (const url of urls) {
      expect(url.startsWith('https://github.com/Nom-nom-hub/fullscreen-clock/blob/main/docs/')).toBe(true);
      expect(html).toContain(`href="${url}"`);
    }
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
  });

  it('inside Tauri, each Help link asks the opener for the exact URL and prevents default', async () => {
    setWindow({ __TAURI_INTERNALS__: {} });
    const urls = helpUrls();
    const prevents = urls.map(() => vi.fn());
    for (let i = 0; i < urls.length; i++) {
      const opened = await openExternalLink(urls[i], { preventDefault: prevents[i] });
      expect(opened).toBe(true);
    }
    expect(openUrlMock).toHaveBeenCalledTimes(urls.length);
    expect(openUrlMock.mock.calls.map((call) => call[0])).toEqual(urls);
    for (const prevent of prevents) expect(prevent).toHaveBeenCalledTimes(1);
  });

  it('in a browser, a Help link keeps its default and never calls the opener', async () => {
    setWindow({});
    const prevent = vi.fn();
    const opened = await openExternalLink(`${HELP_DOCS_BASE}docs/HELP.md`, { preventDefault: prevent });
    expect(opened).toBe(false);
    expect(prevent).not.toHaveBeenCalled();
    expect(openUrlMock).not.toHaveBeenCalled();

    // Only the old global marker is present: that is not the Tauri v2 runtime used by the app.
    setWindow({ __TAURI__: {} });
    const oldPrevent = vi.fn();
    expect(await openExternalLink(`${HELP_DOCS_BASE}docs/HELP.md`, { preventDefault: oldPrevent })).toBe(false);
    expect(oldPrevent).not.toHaveBeenCalled();
    expect(openUrlMock).not.toHaveBeenCalled();
  });

  it('allows only https URLs for this repository and rejects wider or non-https URLs', () => {
    expect(isAllowedExternalLink(HELP_REPO_URL)).toBe(true);
    expect(isAllowedExternalLink(`${HELP_REPO_URL}/blob/main/docs/HELP.md`)).toBe(true);
    expect(isAllowedExternalLink(`${HELP_REPO_URL}?tab=readme`)).toBe(true);

    expect(isAllowedExternalLink(`http://github.com/Nom-nom-hub/fullscreen-clock/blob/main/docs/HELP.md`)).toBe(false);
    expect(isAllowedExternalLink('https://github.com/other/repo')).toBe(false);
    expect(isAllowedExternalLink('https://github.com/Nom-nom-hub/fullscreen-clock-evil')).toBe(false);
    expect(isAllowedExternalLink('https://github.com/Nom-nom-hub/fullscreen-clock.attacker.example/x')).toBe(false);
    expect(isAllowedExternalLink('https://github.com@evil.example/Nom-nom-hub/fullscreen-clock')).toBe(false);
    expect(isAllowedExternalLink('https://nom-nom-hub.github.io/fullscreen-clock/')).toBe(false);
    expect(isAllowedExternalLink('mailto:someone@example.com')).toBe(false);
    expect(isAllowedExternalLink('file:///C:/Windows/System32/calc.exe')).toBe(false);
    expect(isAllowedExternalLink('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalLink('not a url')).toBe(false);
  });

  it('inside Tauri, a disallowed URL is not sent to the opener and default is not prevented', async () => {
    setWindow({ __TAURI_INTERNALS__: {} });
    const prevent = vi.fn();
    expect(await openExternalLink('https://example.com/page', { preventDefault: prevent })).toBe(false);
    expect(await openExternalLink('mailto:someone@example.com', { preventDefault: prevent })).toBe(false);
    expect(prevent).not.toHaveBeenCalled();
    expect(openUrlMock).not.toHaveBeenCalled();
  });

  it('every external link in the app goes through the shared helper', () => {
    const files = srcFiles(join(root, 'src'));
    const external: { file: string; tag: string }[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text).not.toContain('window.open(');
      // Opening anchor tag, allowing JSX expressions such as onClick={(e) => ...} that contain `>`.
      for (const match of text.matchAll(/<a\b(?:(?:[^>{])|\{[^}]*\})*>/g)) {
        const tag = match[0];
        if (/target="_blank"|href="https?:\/\//.test(tag)) external.push({ file, tag });
      }
    }
    expect(external.length).toBeGreaterThanOrEqual(1);
    for (const { file, tag } of external) {
      expect(tag, `${file}: ${tag}`).toContain('openExternalLink');
    }
    const help = readFileSync(join(root, 'src/help/Help.tsx'), 'utf8');
    expect(help).toContain("import { HELP_DOCS_BASE, openExternalLink } from '../services/externalLink';");
    expect(help).toContain('onClick={(e) => { void openExternalLink(card.link, e); }}');
  });

  it('the desktop shell registers the opener plugin with a tight https repository scope', () => {
    const cargo = readFileSync(join(root, 'src-tauri/Cargo.toml'), 'utf8');
    expect(cargo).toMatch(/^tauri-plugin-opener = "2"$/m);
    const lib = readFileSync(join(root, 'src-tauri/src/lib.rs'), 'utf8');
    expect(lib).toContain('.plugin(tauri_plugin_opener::init())');
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(pkg.dependencies['@tauri-apps/plugin-opener']).toMatch(/^\^2\./);

    const capability = JSON.parse(readFileSync(join(root, 'src-tauri/capabilities/default.json'), 'utf8'));
    const opener = (capability.permissions as unknown[]).find(
      (p): p is { identifier: string; allow: { url: string }[] } =>
        typeof p === 'object' && p !== null && (p as { identifier?: string }).identifier === 'opener:allow-open-url',
    );
    expect(opener).toBeTruthy();
    expect(opener!.allow.map((entry) => entry.url)).toEqual([
      'https://github.com/Nom-nom-hub/fullscreen-clock',
      'https://github.com/Nom-nom-hub/fullscreen-clock/*',
    ]);
    expect(JSON.stringify(capability)).not.toContain('opener:default');
    expect(JSON.stringify(capability)).not.toContain('mailto:');
    expect(JSON.stringify(capability)).not.toContain('allow-open-path');
    expect(JSON.stringify(capability)).not.toContain('allow-reveal-item-in-dir');
  });
});
