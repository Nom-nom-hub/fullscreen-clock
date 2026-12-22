import { describe, expect, it } from 'vitest';
import { detectResume } from '../src/services/resume';

describe('sleep / resume detection', () => {
  it('returns false when the wall clock and monotonic clock advance together', () => {
    expect(detectResume(1000, 500, 2000, 1500)).toBe(false);
    expect(detectResume(1000, 500, 1000, 500)).toBe(false);
  });

  it('returns true after a suspend: the wall clock jumped 60 s but the monotonic clock only 1 s', () => {
    expect(detectResume(1000, 500, 61000, 1500)).toBe(true);
  });

  it('returns true for large clock corrections in either direction', () => {
    expect(detectResume(1000, 500, 2401, 1500, 400)).toBe(true);
    expect(detectResume(1000, 500, 2400, 1500, 400)).toBe(false);
    expect(detectResume(1000, 500, 500, 1500, 400)).toBe(true);
  });

  it('uses 5 s as the default threshold', () => {
    expect(detectResume(0, 0, 4999, 0)).toBe(false);
    expect(detectResume(0, 0, 5001, 0)).toBe(true);
  });

  it('returns true when the monotonic clock goes backwards', () => {
    expect(detectResume(1000, 500, 1500, 100)).toBe(true);
  });

  it('ignores invalid input', () => {
    expect(detectResume(Number.NaN, 0, 1000, 0)).toBe(false);
    expect(detectResume(0, 0, Number.POSITIVE_INFINITY, 0)).toBe(false);
  });
});
