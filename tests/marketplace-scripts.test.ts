import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function runScript(rel: string, args: string[] = []): string {
  return execFileSync(process.execPath, [resolve(root, rel), ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30_000,
  });
}

describe('marketplace validator scripts', () => {
  it('validates every submission in the official catalog', () => {
    const out = runScript('marketplace/scripts/validate.mjs', ['--all']);
    expect(out).toMatch(/OK: \d+ submission\(s\) valid/);
  });

  it('passes the validator self-test, including the anti-bloat name rules', () => {
    const out = runScript('marketplace/scripts/selftest.mjs');
    expect(out).toMatch(/duplicate ids across files rejected/);
    expect(out).toMatch(/duplicate design names rejected/);
    expect(out).toMatch(/built-in preset names rejected/);
    expect(out).toMatch(/PASS: marketplace validator selftest/);
  });
});
